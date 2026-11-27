"""Local HTTP adapter. All grading and game state live in Engine."""
import asyncio
import hashlib
import logging
import os
import re
import secrets
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from threading import Lock
from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, Query, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from engine import Engine, GameError
from battle.game import Battles
from battle.http import router as battle_router

ROOT = Path(__file__).resolve().parent
log = logging.getLogger("uvicorn.error")


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class NewSession(Payload):
    mode: Literal["daily", "unlimited"]
    seconds: int | None = Field(None, ge=0, le=120)


class Round(Payload):
    index: int = Field(ge=1, le=100)


class Attempt(Round):
    action: Literal["submit", "skip"]
    key: str = Field(min_length=8, max_length=80, pattern=r"^[a-zA-Z0-9_-]+$")
    text: str = Field("", max_length=120)


class Report(Round):
    note: str = Field(min_length=2, max_length=500)


async def prepare_dailies(game):
    while True:
        now = datetime.now(timezone.utc)
        midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        try:
            for day in [now.date(), midnight.date()]:
                await asyncio.to_thread(game.prepare, day.isoformat())
        except Exception:
            log.exception("Scheduled daily preparation failed")
            await asyncio.sleep(60)
        else:
            await asyncio.sleep(max(1, midnight.timestamp() - time.time()))


def create_app(db_path=None, bank_path=None):
    @asynccontextmanager
    async def lifespan(app):
        path = Path(db_path or os.getenv("POKEGUESS_DB") or os.getenv("RARE_ATLAS_DB") or ROOT / "var" / "game.sqlite3")
        path.parent.mkdir(parents=True, exist_ok=True)
        app.state.game = Engine(str(path), str(bank_path or ROOT / "catalogue" / "bank.json"),
                                rounds=int(os.getenv("RARE_ATLAS_ROUNDS", "7")),
                                seconds=int(os.getenv("RARE_ATLAS_SECONDS", "25")))
        app.state.battles = Battles(app.state.game)
        preparation = asyncio.create_task(prepare_dailies(app.state.game))
        try:
            yield
        finally:
            preparation.cancel()
            with suppress(asyncio.CancelledError):
                await preparation

    app = FastAPI(title="PokeGuess", version="1.0", lifespan=lifespan, docs_url=None, redoc_url=None)
    app.include_router(battle_router)
    requests = defaultdict(deque)
    lock = Lock()

    @app.middleware("http")
    async def guard(req: Request, call_next):
        started = time.monotonic()
        raw = req.cookies.get("atlas_guest", "")
        fresh = not re.fullmatch(r"[A-Za-z0-9_-]{43}", raw)
        if fresh:
            raw = secrets.token_urlsafe(32)
        req.state.guest = hashlib.sha256(raw.encode()).hexdigest()
        if req.method == "POST":
            origin = req.headers.get("origin")
            if (origin and urlsplit(origin).netloc != req.headers.get("host")) or req.headers.get("x-atlas-request") != "1":
                return JSONResponse({"detail": "Use the game page to send this request."}, 403)
            size = req.headers.get("content-length", "")
            if not size.isdigit() or int(size) > 8192:
                return JSONResponse({"detail": "Request is too large or missing a length."}, 413)
            if req.headers.get("content-type", "").split(";")[0] != "application/json":
                return JSONResponse({"detail": "Send a JSON request."}, 415)
            # Per-address ceiling also covers rapid guest-cookie rotation on this private server.
            address = req.client.host if req.client else "local"
            with lock:
                times = requests[address]
                while times and started - times[0] > 60:
                    times.popleft()
                if len(times) >= 150:
                    return JSONResponse({"detail": "Please wait a moment before trying again."}, 429)
                times.append(started)
        response = await call_next(req)
        if fresh and (req.url.path == "/" or req.url.path.startswith("/api/")):
            response.set_cookie("atlas_guest", raw, httponly=True, samesite="strict",
                                secure=req.url.scheme == "https", max_age=365 * 86400, path="/")
        response.headers.update({
            "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            "Cache-Control": "no-store" if not req.url.path.startswith("/assets/") else "no-cache",
        })
        if req.method == "POST":
            log.info("operation=%s status=%d elapsed_ms=%.1f",
                     req.url.path.rsplit("/", 1)[-1], response.status_code, 1000 * (time.monotonic() - started))
        return response

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1","localhost","[::1]","testserver"])

    @app.exception_handler(GameError)
    async def game_error(req, exc):
        return JSONResponse({"detail": exc.message}, status_code=exc.status)

    @app.get("/api/home")
    def home(req: Request):
        game = req.app.state.game
        return {**game.stats(req.state.guest), "practice_seconds": game.seconds}

    @app.post("/api/sessions")
    def create(req: Request, body: NewSession):
        return req.app.state.game.create(req.state.guest, body.mode, body.seconds)

    @app.get("/api/sessions/{sid}")
    def session(req: Request, sid: str):
        return req.app.state.game.get(req.state.guest, sid)

    @app.post("/api/sessions/{sid}/start")
    def start(req: Request, sid: str, body: Round):
        return req.app.state.game.start(req.state.guest, sid, body.index)

    @app.post("/api/sessions/{sid}/act")
    def act(req: Request, sid: str, body: Attempt):
        state = req.app.state.game.act(req.state.guest, sid, body.index, body.key, body.action, body.text)
        log.info("round=%s verdict=%s", body.index, state.get("feedback", {}).get("code", state["phase"]))
        return state

    @app.post("/api/sessions/{sid}/advance")
    def advance(req: Request, sid: str, body: Round):
        return req.app.state.game.advance(req.state.guest, sid, body.index)

    @app.post("/api/sessions/{sid}/report")
    def report(req: Request, sid: str, body: Report):
        return req.app.state.game.report(req.state.guest, sid, body.index, body.note)

    @app.get("/api/journal")
    def journal(req: Request, q: str = Query("", max_length=100), kind: str = Query("", max_length=50),
                page: int = Query(1, ge=1, le=10000)):
        return req.app.state.game.journal(q, kind, page)

    @app.get("/")
    def index():
        return FileResponse(ROOT / "web" / "index.html")

    app.mount("/assets", StaticFiles(directory=ROOT / "web" / "assets"), name="assets")
    return app


app = create_app()
