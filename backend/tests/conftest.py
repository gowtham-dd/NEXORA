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
os.environ["GEMINI_API_KEY"] = ""  # tests use the rule-based paths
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
