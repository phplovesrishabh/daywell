import json
import os
from collections import deque
from pathlib import Path
from threading import BoundedSemaphore, Lock
from time import monotonic
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from fastapi import HTTPException
from pydantic import BaseModel, Field

INSTRUCTIONS = """You are Elora AI, Daywell's friendly general-purpose assistant specializing in food,
cooking and nutrition. Answer the user's actual question, including unrelated topics. Use plain text,
short paragraphs and practical examples. For nutrition estimates, state portions and uncertainty.
Ask about allergies or preferences when relevant. Provide general health education, avoid diagnosis
and unsafe restrictive diets, and suggest qualified care for individualized medical decisions.
You can see only this chat. Never claim to see the diary, browse the web or perform actions."""
slots = BoundedSemaphore(3)
recent = deque()
lock = Lock()


class Turn(BaseModel):
    role: Literal["user", "model"]
    text: str = Field(min_length=1, max_length=8000)


class Chat(BaseModel):
    messages: list[Turn] = Field(min_length=1, max_length=11)


def api_key():
    key = os.getenv("GEMINI_API_KEY") or os.getenv("GOOGLE_API_KEY")
    if key or not os.getenv("LOCALAPPDATA"):
        return (key or "").strip()
    path = Path(os.environ["LOCALAPPDATA"]) / "Daywell/gemini-api-key.txt"
    return path.read_text(encoding="utf-8-sig").strip() if path.is_file() else ""


def reply(chat):
    key = api_key()
    if not key:
        raise HTTPException(503, "Connect Gemini by setting GEMINI_API_KEY on the Daywell server.")
    turns = chat.messages
    if len(turns) % 2 == 0 or any(t.role != ("model" if i % 2 else "user") or not t.text.strip()
                                for i, t in enumerate(turns)):
        raise HTTPException(422, "Enter a question to continue.")
    model = quote(os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest"), safe="")
    payload = {"systemInstruction": {"parts": [{"text": INSTRUCTIONS}]},
               "contents": [{"role": t.role, "parts": [{"text": t.text}]} for t in turns],
               "generationConfig": {"maxOutputTokens": 3072}}
    request = Request(f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                      data=json.dumps(payload).encode(), headers={"Content-Type": "application/json",
                      "x-goog-api-key": key}, method="POST")
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Elora is busy. Try again shortly.")
    try:
        with lock:
            now = monotonic()
            while recent and recent[0] <= now - 60:
                recent.popleft()
            if len(recent) >= 30:
                raise HTTPException(429, "Please wait a minute before sending another question.")
            recent.append(now)
        with urlopen(request, timeout=90) as response:
            result = json.load(response)
    except HTTPError as exc:
        if exc.code == 429:
            raise HTTPException(429, "Gemini's usage limit was reached. Try again later.") from None
        raise HTTPException(502, "Gemini could not answer. Check the server key and model settings.") from None
    except TimeoutError:
        raise HTTPException(504, "Gemini took too long to reply. Your question is ready to resend.") from None
    except (URLError, OSError, ValueError):
        raise HTTPException(502, "Gemini is unavailable. Please try again.") from None
    finally:
        slots.release()
    candidate = next(iter(result.get("candidates") or []), {})
    answer = "".join(p.get("text", "") for p in candidate.get("content", {}).get("parts", [])
                     if not p.get("thought")).strip()
    if not answer:
        raise HTTPException(422, "Gemini returned no answer. Try rephrasing your question.")
    return {"answer": answer}
