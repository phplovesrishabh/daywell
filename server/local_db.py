"""Start the private Windows development cluster using PostgreSQL command-line tools."""

import os
from pathlib import Path
import secrets
import shutil
import subprocess

import psycopg
from psycopg.conninfo import make_conninfo


def local_database_url():
    if os.name != "nt":
        raise RuntimeError("Set DATABASE_URL to a PostgreSQL database for Daywell.")
    base = Path(os.environ["LOCALAPPDATA"]) / "Daywell"
    installed = shutil.which("pg_ctl")
    fallback = Path(installed).parent if installed else base / "runtime/pgsql/bin"
    binaries = Path(os.environ.get("DAYWELL_PG_BIN", fallback))
    if not (binaries / "pg_ctl.exe").is_file():
        raise RuntimeError("Set DAYWELL_PG_BIN to the PostgreSQL bin directory, or set DATABASE_URL.")
    base.mkdir(parents=True, exist_ok=True)
    data = base / "postgres"
    secret = base / "postgres-password"
    try:
        with secret.open("x", encoding="ascii") as file:
            file.write(secrets.token_urlsafe(32))
    except FileExistsError:
        pass
    password = secret.read_text(encoding="ascii")
    if not (data / "PG_VERSION").exists():
        subprocess.run([binaries / "initdb.exe", "-D", data, "-U", "daywell",
                        "--auth=scram-sha-256", "--encoding=UTF8", f"--pwfile={secret}"],
                       check=True)
    ctl = [binaries / "pg_ctl.exe", "-D", data]
    status = subprocess.run([*ctl, "status"], stdout=subprocess.DEVNULL)
    if status.returncode == 3:
        subprocess.run([*ctl, "-w", "-l", base / "postgres.log", "-o",
                        "-h 127.0.0.1 -p 55432", "start"], check=True)
    else:
        status.check_returncode()
    dsn = make_conninfo(host="127.0.0.1", port=55432, user="daywell", password=password)
    with psycopg.connect(dsn, dbname="postgres", autocommit=True) as conn:
        if not conn.execute("SELECT 1 FROM pg_database WHERE datname = 'daywell'").fetchone():
            conn.execute("CREATE DATABASE daywell")
    return make_conninfo(dsn, dbname="daywell")
