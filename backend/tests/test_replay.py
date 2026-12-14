from sqlalchemy import func, select

from app import live, risk
from app.db import SessionLocal
from app.models import RiskWindow


def _last(db):
    return db.scalar(select(func.max(RiskWindow.window_idx)))


def test_restart_resumes_where_history_ends():
    live.tick()
    with SessionLocal() as db:
        stored = _last(db)
        risk.engine().cursor = 120  # what a fresh process would start with
        live.resume(db)
    assert risk.engine().cursor == stored


def test_wrap_around_keeps_latest_point_current():
    risk.engine().cursor = risk.engine().last_window
    window = live.tick()
    with SessionLocal() as db:
        assert _last(db) == window
