"""Local HTTP adapter. All grading and game state live in Engine."""
import asyncio
import base64
import hmac
import logging
import os
import time
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException

from engine import Engine, GameError
from battle.game import Battles
from battle.http import router as battle_router
from battle.account_http import router as account_router
from battle.database import location
from battle.identity import Identity, SESSION_SECONDS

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


async def prepare_dailies(game, identity):
    while True:
        now = datetime.now(timezone.utc)
        midnight = (now + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
        try:
            await asyncio.to_thread(identity.expire)
            for day in [now.date(), midnight.date()]:
                await asyncio.to_thread(game.prepare, day.isoformat())
        except Exception:
            log.exception("Scheduled daily preparation failed")
            await asyncio.sleep(60)
        else:
            await asyncio.sleep(max(1, midnight.timestamp() - time.time()))


def create_app(db_path=None, bank_path=None):
    environment = os.getenv("POKEGUESS_ENV")
    beta = environment == "beta"
    production = beta or environment == "production"
    origin = os.getenv("POKEGUESS_ORIGIN", "").rstrip("/")
    parsed = urlsplit(origin)
    if production and (parsed.scheme != "https" or not parsed.hostname or parsed.path or parsed.query or parsed.fragment or parsed.username):
        raise ValueError("Set POKEGUESS_ORIGIN to the production site's HTTPS origin.")
    beta_credential = None
    if beta:
        password = os.getenv("POKEGUESS_BETA_PASSWORD")
        if not password or not password.strip():
            raise ValueError("Set POKEGUESS_BETA_PASSWORD before starting a private beta.")
        beta_credential = base64.b64encode(("trainer:" + password).encode())
    development = environment == "development" and (ROOT / "devtools/server.py").is_file()

    @asynccontextmanager
    async def lifespan(app):
        target = db_path or location()
        if production and not str(target).startswith(("postgres://", "postgresql://")):
            raise ValueError("Production requires PostgreSQL.")
        app.state.game = Engine(target, str(bank_path or ROOT / "catalogue" / "bank.json"),
                                rounds=int(os.getenv("RARE_ATLAS_ROUNDS", "7")),
                                seconds=int(os.getenv("RARE_ATLAS_SECONDS", "25")))
        app.state.battles = Battles(app.state.game, beta=beta)
        app.state.game.authenticated_players = True
        app.state.accounts = app.state.battles.accounts
        app.state.identity = Identity(app.state.accounts)
        app.state.development = development
        preparation = asyncio.create_task(prepare_dailies(app.state.game, app.state.identity))
        try:
            yield
        finally:
            preparation.cancel()
            with suppress(asyncio.CancelledError):
                await preparation

    app = FastAPI(title="PokeGuess", version="1.0", lifespan=lifespan, docs_url=None, redoc_url=None)
    app.include_router(battle_router)
    app.include_router(account_router)
    if development:
        from devtools.server import router as dev_router
        app.include_router(dev_router)
        dev_web = ROOT / "devtools" / "web"
        if dev_web.is_dir():
            app.mount("/dev", StaticFiles(directory=dev_web, html=True), name="development-tools")

    def error(status, message):
        return JSONResponse({"detail": message, "error": {"status": status, "message": message}}, status)

    def admit(identity, address):
        with identity.engine.database.transaction() as db:
            return identity.limit(db, "api/" + address, 600, 60)

    @app.middleware("http")
    async def guard(req: Request, call_next):
        started = time.monotonic()
        dynamic = req.url.path == "/" or req.url.path.startswith("/api/")
        write = req.method not in {"GET", "HEAD", "OPTIONS"}
        response = None
        req.state.address = req.client.host if req.client else "local"
        health_check = req.url.path == "/health" and req.method in {"GET", "HEAD"}
        if beta_credential is not None and not health_check:
            scheme, _, token = req.headers.get("authorization", "").partition(" ")
            if scheme.lower() != "basic" or not hmac.compare_digest(token.encode("latin-1"), beta_credential):
                response = error(401, "Use the username and password from your beta invitation.")
                response.headers["WWW-Authenticate"] = 'Basic realm="PokeGuess beta", charset="UTF-8"'
        if response is None and (dynamic or req.url.path == "/health"):
            if not await asyncio.to_thread(admit, app.state.identity, req.state.address):
                response = error(429, "Please wait a moment before trying again.")
        if response is None and write:
            expected = origin or f"{req.url.scheme}://{req.headers.get('host', '')}"
            size = req.headers.get("content-length", "0")
            if req.headers.get("origin") != expected or req.headers.get("x-atlas-request") != "1":
                response = error(403, "Use the game page to send this request.")
            elif not size.isdigit() or int(size) > 16384 or "transfer-encoding" in req.headers:
                response = error(413, "Request is too large or missing a length.")
            elif (req.method != "DELETE" or int(size)) and req.headers.get("content-type", "").split(";")[0] != "application/json":
                response = error(415, "Send a JSON request.")
        if response is None:
            if dynamic:
                req.state.guest, req.state.session_token, req.state.renew_cookie = await asyncio.to_thread(
                    app.state.identity.session, req.cookies.get("pokeguess_session"), req.cookies.get("atlas_guest"))
            response = await call_next(req)
            if dynamic:
                secure = production or req.url.scheme == "https"
                if req.state.session_token and (req.state.renew_cookie or req.state.session_token != req.cookies.get("pokeguess_session")):
                    response.set_cookie("pokeguess_session", req.state.session_token, httponly=True, samesite="lax",
                                        secure=secure, max_age=SESSION_SECONDS, path="/")
                elif req.state.session_token is None:
                    response.delete_cookie("pokeguess_session", httponly=True, secure=secure, samesite="lax")
                if "atlas_guest" in req.cookies:
                    response.delete_cookie("atlas_guest", httponly=True, secure=secure)
        response.headers.update({
            "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            "X-Frame-Options": "DENY",
            "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
            "Cache-Control": "no-store" if response.status_code == 401 or not req.url.path.startswith("/assets/") else "no-cache",
        })
        if beta:
            response.headers["Cache-Control"] = "private, " + response.headers["Cache-Control"]
            response.headers["X-Robots-Tag"] = "noindex, nofollow"
        if production:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        if write:
            log.info("operation=%s status=%d elapsed_ms=%.1f",
                     req.url.path.rsplit("/", 1)[-1], response.status_code, 1000 * (time.monotonic() - started))
        return response

    app.add_middleware(TrustedHostMiddleware, allowed_hosts=[parsed.hostname] if production else
                       ["127.0.0.1", "localhost", "[::1]", "testserver", *([parsed.hostname] if parsed.hostname else [])])

    @app.exception_handler(GameError)
    async def game_error(req, exc):
        return error(exc.status, exc.message)

    @app.exception_handler(RequestValidationError)
    async def invalid_input(req, exc):
        return error(422, "Check the fields and try again.")

    @app.exception_handler(StarletteHTTPException)
    async def http_error(req, exc):
        return error(exc.status_code, str(exc.detail))

    @app.get("/health")
    def health(req: Request):
        with req.app.state.game._connection() as db:
            db.execute("SELECT 1").fetchone()
        return {"status": "ok"}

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

    @app.get("/sw.js")
    def offline_shell():
        return FileResponse(ROOT / "web" / "sw.js", media_type="text/javascript")

    app.mount("/assets", StaticFiles(directory=ROOT / "web" / "assets"), name="assets")
    return app


app = create_app()
