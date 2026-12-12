import os
import shutil
import sys
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / "demo_dbs"))

_tmp = Path(tempfile.mkdtemp(prefix="nexora_test_"))
os.environ["PLATFORM_DATABASE_URL"] = f"sqlite:///{(_tmp / 'platform.db').as_posix()}"
# Tests are hermetic: never reach a real LLM, whatever backend/.env says.
for _k in ("GEMINI_API_KEY", "GEMINI_API_KEYS", "VERTEX_PROJECT", "VERTEX_API_KEY", "GOOGLE_APPLICATION_CREDENTIALS",
           "SUPABASE_URL", "SUPABASE_JWT_SECRET"):
    os.environ[_k] = ""
os.environ["LLM_BACKEND"] = "gemini"
os.environ["RATE_LIMIT_ENABLED"] = "false"  # test_security turns it on for its own check
os.environ["APP_ENV"] = "development"
os.environ["TWILIO_AUTH_TOKEN"] = ""
os.environ["DRIFT_CHECK_INTERVAL_SECONDS"] = "0"


@pytest.fixture(scope="session")
def hotel_db() -> Path:
    from seed_hotel import seed

    path = _tmp / "hotel.db"
    seed(f"sqlite:///{path.as_posix()}", guests=120)
    return path


def ro_url(path: Path) -> str:
    return f"sqlite:///file:{path.as_posix()}?mode=ro&uri=true"


def rw_url(path: Path) -> str:
    return f"sqlite:///{path.as_posix()}"


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from app.main import app

    with TestClient(app) as c:
        yield c


def pytest_sessionfinish(session, exitstatus):
    shutil.rmtree(_tmp, ignore_errors=True)
