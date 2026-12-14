"""One application startup per session; the seeded database is snapshotted and restored before every test."""
import os
import sqlite3

os.environ.update(DATABASE_URL="sqlite:///:memory:", LIVE_TICK_SECONDS="0", PBKDF2_ITERATIONS="1000",
                  DEMO_PASSWORD="Demo-pass-2026", COOKIE_SECURE="false")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import live, risk, security  # noqa: E402
from app.db import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.routers import ops  # noqa: E402

CSRF = {"X-Requested-With": "akms"}
PASSWORD = "Demo-pass-2026"


def _copy(restore: bool, snapshot: sqlite3.Connection) -> None:
    raw = engine.raw_connection()
    try:
        live_db = raw.driver_connection
        source, target = (snapshot, live_db) if restore else (live_db, snapshot)
        source.backup(target)
    finally:
        raw.close()


@pytest.fixture(scope="session")
def seeded():
    with TestClient(app):
        snapshot = sqlite3.connect(":memory:", check_same_thread=False)
        _copy(False, snapshot)
        model = risk.engine()
        yield snapshot, model.raw.copy(), model.scored, model.cursor
        snapshot.close()


@pytest.fixture(autouse=True)
def fresh_state(seeded):
    snapshot, raw, scored, cursor = seeded
    _copy(True, snapshot)
    model = risk.engine()
    model.raw, model.scored, model.cursor = raw.copy(), scored, cursor
    security.limiter.reset()
    ops._cache.update(at=0.0, value=None)
    live.subscribers.clear()


@pytest.fixture
def anon():
    return TestClient(app, headers=CSRF)


@pytest.fixture
def as_user():
    def login(username: str) -> TestClient:
        client = TestClient(app, headers=CSRF)
        response = client.post("/api/auth/login", json={"username": username, "password": PASSWORD})
        assert response.status_code == 200, response.text
        return client

    return login


@pytest.fixture
def officer(as_user):
    return as_user("officer")


@pytest.fixture
def operator(as_user):
    return as_user("operator")


@pytest.fixture
def db():
    with SessionLocal() as session:
        yield session


@pytest.fixture
def new_key(operator):
    response = operator.post("/api/keys", json={"name": "test-key-01", "service": "web_app", "criticality": 2})
    assert response.status_code == 201, response.text
    return response.json()
