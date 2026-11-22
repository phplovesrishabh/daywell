import hashlib
import secrets
import os
from contextlib import asynccontextmanager
from datetime import date, timedelta
from pathlib import Path
from typing import Annotated, Literal
from uuid import UUID, uuid4
from urllib.parse import urlsplit

import psycopg
from fastapi import Depends, FastAPI, Header, HTTPException, Request, Response
from fastapi.staticfiles import StaticFiles
from psycopg_pool import ConnectionPool, PoolTimeout, TooManyRequests
from starlette.middleware.trustedhost import TrustedHostMiddleware
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from fastapi import Query
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, StringConstraints
from .elora import Chat, reply
from .local_db import local_database_url

ROOT = Path(__file__).resolve().parent.parent


SITES_MODE = os.getenv("DAYWELL_SITES_MODE") == "1"
GATEWAY_KEY = os.getenv("DAYWELL_GATEWAY_KEY", "")


@asynccontextmanager
async def lifespan(app: FastAPI):
    if SITES_MODE and (len(GATEWAY_KEY) < 32 or not os.getenv("DATABASE_URL") or not os.getenv("DAYWELL_HOSTS")):
        raise RuntimeError("Configure DATABASE_URL, DAYWELL_HOSTS and a gateway key of at least 32 characters.")
    url = os.environ.get("DATABASE_URL") or local_database_url()
    with psycopg.connect(url) as conn:
        conn.execute("SELECT pg_advisory_xact_lock(39827104)")
        conn.execute((ROOT / "server/schema.sql").read_text(encoding="utf-8"))
    with ConnectionPool(url, min_size=1, max_size=int(os.getenv("DAYWELL_POOL_SIZE", "8")),
                        max_waiting=32, timeout=3, kwargs={"row_factory": dict_row}) as pool:
        app.state.pool = pool
        yield


app = FastAPI(title="Daywell API", version="1.0", lifespan=lifespan)


class LimitRequestBody:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or scope["method"] not in {"POST", "PUT", "PATCH"}:
            return await self.app(scope, receive, send)
        limit = 2 * 1024 * 1024 if scope["path"] == "/api/diary/import" else 16 * 1024
        if scope["path"] == "/api/elora/chat":
            limit = 512 * 1024
        body = bytearray()
        while True:
            message = await receive()
            if message["type"] == "http.disconnect":
                return
            chunk = message.get("body", b"")
            if len(body) + len(chunk) > limit:
                return await JSONResponse({"detail": "Request too large"}, status_code=413)(scope, receive, send)
            body.extend(chunk)
            if not message.get("more_body"):
                break
        async def replay():
            nonlocal body
            if body is None:
                return await receive()
            data, body = bytes(body), None
            return {"type": "http.request", "body": data}
        await self.app(scope, replay, send)


app.add_middleware(LimitRequestBody)


@app.exception_handler(RequestValidationError)
async def invalid_input(request, error):
    return JSONResponse({"detail": "Invalid request fields"}, status_code=422)


app.add_middleware(TrustedHostMiddleware, allowed_hosts=os.getenv(
    "DAYWELL_HOSTS", "localhost,127.0.0.1,[::1]").split(","))


@app.exception_handler(TooManyRequests)
@app.exception_handler(PoolTimeout)
async def pool_busy(request, error):
    return JSONResponse({"detail": "Database busy. Try again shortly."}, status_code=503,
                        headers={"Retry-After": "3"})


@app.middleware("http")
async def privacy_headers(request, call_next):
    if SITES_MODE and not secrets.compare_digest(
        request.headers.get("x-daywell-gateway-key", "").encode(), GATEWAY_KEY.encode()
    ):
        return JSONResponse({"detail": "Gateway access required"}, status_code=403,
                            headers={"Cache-Control": "no-store"})
    origin = request.headers.get("origin")
    if request.method not in {"GET", "HEAD", "OPTIONS"} and origin and urlsplit(origin).netloc != request.headers.get("host"):
        return JSONResponse({"detail": "Cross-origin write rejected"}, status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Frame-Options"] = "DENY"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    if request.url.path in {"/", "/index.html"}:
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
            "font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'; object-src 'none'; base-uri 'none'")
    return response


def database(request: Request):
    with request.app.state.pool.connection() as conn:
        yield conn


DB = Annotated[psycopg.Connection, Depends(database, scope="function")]
def digest(token: str):
    return hashlib.sha256(token.encode()).hexdigest()


def session_diary(request, db):
    token = request.cookies.get("daywell_session", "")
    row = db.execute("SELECT diary_id FROM daywell_sessions WHERE digest=%s AND expires_at>now()",
                     (digest(token),)).fetchone()
    return row["diary_id"] if row else None


def issue_session(request, response, db, diary):
    token = secrets.token_urlsafe(32)
    db.execute("INSERT INTO daywell_sessions VALUES (%s,%s,now()+interval '365 days')", (digest(token), diary))
    response.set_cookie("daywell_session", token, httponly=True, samesite="strict",
                        secure=SITES_MODE or request.url.scheme=="https", max_age=31536000, path="/api")


def diary_identity(request: Request, db: DB):
    diary = session_diary(request, db)
    if not diary:
        raise HTTPException(401, "Open or recover a diary")
    expected = request.headers.get("X-Daywell-Context")
    if expected and expected != digest(str(diary)):
        raise HTTPException(409, "The active diary changed. Reload Daywell.")
    return diary


@app.post("/api/session")
def start_session(request: Request, response: Response, db: DB, x_daywell_diary: Annotated[UUID | None, Header()] = None):
    diary = session_diary(request, db)
    if not diary:
        legacy = request.cookies.get("daywell_session") or x_daywell_diary
        try:
            diary = UUID(str(legacy))
        except ValueError:
            raise HTTPException(401, "Open or recover a diary")
        migrated = db.execute("""
            UPDATE daywell_diaries SET legacy_session_closed=true
            WHERE id=%s AND NOT legacy_session_closed RETURNING id
        """,(diary,)).fetchone()
        if not migrated:
            raise HTTPException(401, "Open or recover a diary")
        issue_session(request,response,db,diary)
    return {"context":digest(str(diary))}


@app.post("/api/session/new")
def new_session(request: Request, response: Response, db: DB):
    if session_diary(request,db):
        raise HTTPException(409, "Sign out before creating another diary")
    diary = uuid4()
    issue_session(request,response,db,diary)
    return {"context":digest(str(diary))}


class Restore(BaseModel):
    code: str = Field(min_length=32,max_length=100)


@app.post("/api/session/restore")
def restore_session(body: Restore, request: Request, response: Response, db: DB):
    if session_diary(request,db):
        raise HTTPException(409,"Sign out before switching diaries")
    row=db.execute("SELECT id FROM daywell_diaries WHERE recovery_hash=%s",(digest(body.code.strip()),)).fetchone()
    if not row:
        raise HTTPException(401,"Recovery code not recognized")
    issue_session(request,response,db,row["id"])
    return {"context":digest(str(row["id"]))}


@app.post("/api/session/recovery")
def recovery_code(request: Request, db: DB):
    diary=diary_identity(request,db)
    code=secrets.token_urlsafe(32)
    if not db.execute("UPDATE daywell_diaries SET recovery_hash=%s WHERE id=%s RETURNING id",
                      (digest(code),diary)).fetchone():
        raise HTTPException(404,"Initialize your diary first")
    return {"code":code}


@app.get("/api/session/recovery-status")
def recovery_status(request: Request, db: DB):
    diary=diary_identity(request,db)
    return db.execute("SELECT recovery_hash IS NOT NULL AS available FROM daywell_diaries WHERE id=%s",(diary,)).fetchone()


@app.delete("/api/session")
def end_session(request: Request, response: Response, db: DB):
    diary_identity(request,db)
    db.execute("DELETE FROM daywell_sessions WHERE digest=%s",(digest(request.cookies["daywell_session"]),))
    response.delete_cookie("daywell_session",path="/api")
    return {"signedOut":True}


Diary = Annotated[UUID, Depends(diary_identity)]
Amount = Annotated[float, Field(ge=0, allow_inf_nan=False)]
Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=256)]


class Goal(BaseModel):
    goal: int = Field(gt=0, le=2147483647)


class Meal(BaseModel):
    id: Name
    name: Name
    meal: Literal["Breakfast", "Lunch", "Dinner", "Snack"]
    servings: float = Field(default=1, gt=0, allow_inf_nan=False)
    calories: Amount
    detail: str = Field(default="Custom entry", max_length=512)
    time: str = Field(default="", max_length=64)
    protein: Amount | None = None
    carbs: Amount | None = None
    fat: Amount | None = None
    emoji: str = Field(default="🍽️", max_length=32)


class ImportDiary(Goal):
    meals: list[Meal] = Field(max_length=10000)


def insert_meal(db, diary, day, meal):
    db.execute("""
        INSERT INTO daywell_meals
            (diary_id, day, id, name, meal, calories, detail, time, protein, carbs, fat, servings, emoji)
        VALUES (%(diary)s, %(day)s, %(id)s, %(name)s, %(meal)s, %(calories)s, %(detail)s,
                %(time)s, %(protein)s, %(carbs)s, %(fat)s, %(servings)s, %(emoji)s)
        ON CONFLICT (diary_id, id) DO NOTHING
    """, {**meal.model_dump(), "diary": diary, "day": day})


def read_diary(db, diary, day):
    profile = db.execute("SELECT goal FROM daywell_diaries WHERE id = %s", (diary,)).fetchone()
    if profile is None:
        raise HTTPException(404, "Diary has not been initialized")
    rows = db.execute("""
        SELECT day, id, name, meal, calories, detail, time, protein, carbs, fat, servings, emoji
        FROM daywell_meals WHERE diary_id = %s AND day BETWEEN %s AND %s ORDER BY day, position
    """, (diary, date.fromordinal(max(1, day.toordinal() - 6)), day)).fetchall()
    return {**profile, "meals": rows, **water_total(db, diary, day)}


def water_total(db, diary, day):
    row = db.execute("""
        SELECT COALESCE((SELECT glasses::bigint * 250 FROM daywell_water WHERE diary_id=%s AND day=%s),0)
        + COALESCE((SELECT sum(ml) FROM daywell_drinks WHERE diary_id=%s AND day=%s),0) AS ml
    """, (diary, day, diary, day)).fetchone()
    return {"ml": row["ml"], "glasses": row["ml"] / 250}


@app.get("/api/health")
def health(db: DB):
    db.execute("SELECT 1")
    return {"status": "ok", "service": "Daywell API", "database": "PostgreSQL"}


@app.get("/api/foods")
def foods(db: DB, q: Annotated[str, Query(max_length=256)] = ""):
    return db.execute("""
        SELECT * FROM daywell_foods WHERE strpos(lower(name || ' ' || detail), lower(%s)) > 0
        ORDER BY name LIMIT 100
    """, (q.strip(),)).fetchall()


@app.get("/api/diary")
def diary_snapshot(day: date, diary: Diary, db: DB):
    return read_diary(db, diary, day)


@app.post("/api/diary/import")
def import_once(day: date, body: ImportDiary, diary: Diary, db: DB):
    created = db.execute("""
        INSERT INTO daywell_diaries (id, goal, legacy_session_closed) VALUES (%s, %s, true)
        ON CONFLICT (id) DO NOTHING RETURNING id
    """, (diary, body.goal)).fetchone()
    if created:
        for meal in body.meals:
            insert_meal(db, diary, day, meal)
    return read_diary(db, diary, day)


@app.post("/api/meals", status_code=201)
def add_meal(day: date, body: Meal, diary: Diary, db: DB):
    if not db.execute("SELECT 1 FROM daywell_diaries WHERE id = %s", (diary,)).fetchone():
        raise HTTPException(404, "Diary has not been initialized")
    insert_meal(db, diary, day, body)
    return db.execute("""
        SELECT day, id, name, meal, calories, detail, time, protein, carbs, fat, servings, emoji
        FROM daywell_meals WHERE diary_id = %s AND id = %s
    """, (diary, body.id)).fetchone()


@app.put("/api/meals/{meal_id}")
def update_meal(meal_id: str, body: Meal, diary: Diary, db: DB):
    if meal_id != body.id:
        raise HTTPException(422, "Meal identifier does not match")
    entry = db.execute("""
        UPDATE daywell_meals SET name=%(name)s, meal=%(meal)s, calories=%(calories)s,
        time=%(time)s, detail=%(detail)s, protein=%(protein)s, carbs=%(carbs)s, fat=%(fat)s,
        servings=%(servings)s, emoji=%(emoji)s WHERE diary_id=%(diary)s AND id=%(id)s
        RETURNING day,id,name,meal,calories,time,detail,protein,carbs,fat,servings,emoji
    """, {**body.model_dump(), "diary": diary}).fetchone()
    if not entry:
        raise HTTPException(404, "Entry no longer exists")
    return entry


@app.delete("/api/meals/{meal_id}", status_code=204)
def remove_meal(meal_id: str, diary: Diary, db: DB):
    db.execute("DELETE FROM daywell_meals WHERE diary_id = %s AND id = %s", (diary, meal_id))
    return Response(status_code=204)


@app.put("/api/goal")
def update_goal(body: Goal, diary: Diary, db: DB):
    if not db.execute("UPDATE daywell_diaries SET goal = %s WHERE id = %s RETURNING id",
                      (body.goal, diary)).fetchone():
        raise HTTPException(404, "Diary has not been initialized")
    return body


class Drink(BaseModel):
    ml: int = Field(gt=0, le=10000)


def lock_diary(db, diary):
    if not db.execute("SELECT id FROM daywell_diaries WHERE id=%s FOR UPDATE", (diary,)).fetchone():
        raise HTTPException(404, "Unknown diary")


@app.post("/api/water")
def log_water(day: date, diary: Diary, db: DB, body: Drink | None = None):
    lock_diary(db, diary)
    db.execute("INSERT INTO daywell_drinks(diary_id,day,ml) VALUES(%s,%s,%s)",
               (diary, day, body.ml if body else 250))
    return water_total(db, diary, day)


@app.delete("/api/water")
def undo_water(day: date, diary: Diary, db: DB):
    lock_diary(db, diary)
    removed = db.execute("""
        DELETE FROM daywell_drinks WHERE id=(SELECT max(id) FROM daywell_drinks WHERE diary_id=%s AND day=%s)
        RETURNING id
    """, (diary, day)).fetchone()
    if not removed:
        db.execute("UPDATE daywell_water SET glasses=glasses-1 WHERE diary_id=%s AND day=%s AND glasses>0", (diary, day))
    return water_total(db, diary, day)


@app.get("/api/progress")
def progress(day: date, diary: Diary, db: DB, days: Annotated[int, Query(ge=1, le=90)] = 7):
    start = date.fromordinal(max(1, day.toordinal() - days + 1))
    meals = db.execute("""
        SELECT day, count(*) AS entries, sum(calories) AS calories, sum(protein) AS protein,
        sum(carbs) AS carbs, sum(fat) AS fat, count(protein) AS protein_count,
        count(carbs) AS carbs_count, count(fat) AS fat_count FROM daywell_meals
        WHERE diary_id=%s AND day BETWEEN %s AND %s GROUP BY day ORDER BY day
    """, (diary,start,day)).fetchall()
    water = db.execute("""
        SELECT day,sum(ml)::bigint AS ml FROM (
            SELECT day, ml FROM daywell_drinks WHERE diary_id=%s AND day BETWEEN %s AND %s
            UNION ALL SELECT day, glasses::bigint * 250 FROM daywell_water
            WHERE diary_id=%s AND day BETWEEN %s AND %s AND glasses>0
        ) amounts GROUP BY day
    """, (diary,start,day,diary,start,day)).fetchall()
    return {"meals": meals, "water": water}


@app.post("/api/elora/chat")
def elora_chat(body: Chat, diary: Diary):
    return reply(body)


if (ROOT / "dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "dist", html=True))
