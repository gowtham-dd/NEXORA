import asyncio

try:  # use the OS certificate store (fixes TLS behind antivirus/proxy certificate interception)
    import truststore

    truststore.inject_into_ssl()
except ImportError:  # pragma: no cover
    pass
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware

from app.api import agent, auth, operate, settings as settings_api, setup, tools, twilio
from app.config import get_settings
from app.connectors import ConnectorError
from app.core.db import init_db
from app.ops.drift import drift_loop
from app.core.ratelimit import RateLimit
from app.core.headers import SecurityHeaders

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    if settings.app_env == "production" and (problems := settings.production_problems()):
        raise RuntimeError("Refusing to start in production:\n  - " + "\n  - ".join(problems))
    init_db()
    # Warm the AI clients in the background so the first call/chat doesn't pay ~5 s of setup
    from app.core import llm

    if settings.gemini_enabled:
        asyncio.get_running_loop().run_in_executor(None, llm._candidate_clients)
    task = asyncio.create_task(drift_loop(settings.drift_check_interval_seconds)) if settings.drift_check_interval_seconds > 0 else None
    yield
    if task:
        task.cancel()


_settings = get_settings()
_docs = _settings.enable_docs and not (_settings.is_production and "ENABLE_DOCS" not in os.environ)

app = FastAPI(
    title="NEXORA API",
    docs_url="/docs" if _docs else None,
    redoc_url=None,
    openapi_url="/openapi.json" if _docs else None,
    version="0.1.0",
    description="Database-to-voice agent compiler: connect, discover, generate verified tools, deploy.",
    lifespan=lifespan,
)

# Starlette runs the last-added middleware first: CORS outermost so even 429s carry CORS headers
app.add_middleware(RateLimit)
app.add_middleware(SecurityHeaders)
class LoggingCORSMiddleware(CORSMiddleware):
    """Same as Starlette's, but says in the log WHICH website was refused (otherwise CORS failures are invisible)."""

    def preflight_response(self, request_headers):
        response = super().preflight_response(request_headers)
        if response.status_code == 400:
            logging.getLogger("nexora.cors").warning(
                "Refused cross-origin request from %r: add it to CORS_ORIGINS", request_headers.get("origin")
            )
        return response


app.add_middleware(
    LoggingCORSMiddleware,
    allow_origins=[o.strip().rstrip("/") for o in get_settings().cors_origins.split(",") if o.strip()],
    allow_origin_regex=get_settings().cors_origin_regex or None,
    allow_credentials=False,  # auth is a bearer header, never cookies
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
    max_age=600,
)

@app.exception_handler(ConnectorError)
async def _connector_error(_request: Request, exc: ConnectorError) -> JSONResponse:
    # Database problems are the customer's to fix: say what is wrong, never a stack trace
    return JSONResponse({"detail": str(exc)}, status_code=400)


for r in (auth.router, setup.router, settings_api.router, tools.router, agent.router, operate.router, twilio.router):
    app.include_router(r)


@app.get("/health", tags=["meta"])
def health():
    s = get_settings()
    return {"ok": True, "gemini": s.gemini_enabled, "twilio": bool(s.twilio_account_sid), "google": s.google_oauth_enabled}
