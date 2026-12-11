import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import agent, auth, operate, settings as settings_api, setup, tools, twilio
from app.config import get_settings
from app.core.db import init_db
from app.ops.drift import drift_loop

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    settings = get_settings()
    task = asyncio.create_task(drift_loop(settings.drift_check_interval_seconds)) if settings.drift_check_interval_seconds > 0 else None
    yield
    if task:
        task.cancel()


app = FastAPI(
    title="NEXORA API",
    version="0.1.0",
    description="Database-to-voice agent compiler: connect, discover, generate verified tools, deploy.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in get_settings().cors_origins.split(",") if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in (auth.router, setup.router, settings_api.router, tools.router, agent.router, operate.router, twilio.router):
    app.include_router(r)


@app.get("/health", tags=["meta"])
def health():
    s = get_settings()
    return {"ok": True, "gemini": s.gemini_enabled, "twilio": bool(s.twilio_account_sid), "google": s.google_oauth_enabled}
