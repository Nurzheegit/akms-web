"""Applies the adaptive policy to each new telemetry window and pushes events to browsers (SSE)."""
import asyncio
import logging
from datetime import timedelta

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from . import audit, config, crypto, risk
from .db import SessionLocal
from .models import Alert, CryptoKey, Policy, RiskWindow, utcnow

log = logging.getLogger("akms.live")
subscribers: dict = {}  # queue -> event loop that consumes it


def subscribe() -> asyncio.Queue:
    queue: asyncio.Queue = asyncio.Queue(maxsize=100)
    subscribers[queue] = asyncio.get_running_loop()
    return queue


def unsubscribe(queue: asyncio.Queue) -> None:
    subscribers.pop(queue, None)


def _deliver(queue: asyncio.Queue, message: dict) -> None:
    if queue.full():
        queue.get_nowait()  # a slow client loses the oldest event
    queue.put_nowait(message)


def publish(message: dict) -> None:
    """Safe to call from any thread: asyncio queues are only touched on their own event loop."""
    for queue, loop in list(subscribers.items()):
        try:
            loop.call_soon_threadsafe(_deliver, queue, message)
        except RuntimeError:  # the loop is already closed
            unsubscribe(queue)


def store_window(db: Session, key: CryptoKey, window: int) -> float:
    r = risk.engine().row(key.fleet_index, window)
    existing = db.scalar(select(RiskWindow).where(RiskWindow.key_id == key.id, RiskWindow.window_idx == window))
    row = existing or RiskWindow(key_id=key.id, window_idx=window)
    row.ts, row.ops, row.failed_ratio = r.timestamp.to_pydatetime(), int(r.ops_count), float(r.failed_ratio)
    row.unique_ips, row.risk, row.attack = int(r.unique_ips), float(r.risk), bool(r.is_attack)
    db.add(row)
    key.risk = row.risk
    return row.risk


def decide(db: Session, key: CryptoKey, window: int, value: float, policy: Policy) -> None:
    """Adaptive algorithm: alert, automatic rotation with cooldown, forced rotation at the maximum cryptoperiod."""
    cooldown = timedelta(seconds=policy.cooldown_windows * max(config.LIVE_TICK_SECONDS, 1))
    age = utcnow().replace(tzinfo=None) - key.rotated_at.replace(tzinfo=None)
    if age > timedelta(days=policy.max_age_days):
        crypto.new_version(db, key)
        audit.record(db, "risk-engine", "key.rotate", key.name, "maximum cryptoperiod reached")
        return
    if value < policy.alert_threshold:
        return
    recent = db.scalar(select(Alert).where(Alert.key_id == key.id).order_by(Alert.id.desc()).limit(1))
    fresh = recent is not None and utcnow().replace(tzinfo=None) - recent.created_at.replace(tzinfo=None) < cooldown
    rotate = policy.auto_rotate and value >= policy.rotate_threshold
    if fresh and (not rotate or recent.action == "rotated"):
        return  # hysteresis in time: one incident, one rotation
    action = "rotated" if rotate else "alert"
    reason = f"risk {value:.2f} >= {policy.rotate_threshold if rotate else policy.alert_threshold:.2f} at window {window}"
    db.add(Alert(key_id=key.id, risk=value, action=action, reason=reason))
    if rotate:
        version = crypto.new_version(db, key)
        audit.record(db, "risk-engine", "key.rotate", key.name, f"automatic, {reason}, new version {version.version}")
    else:
        audit.record(db, "risk-engine", "alert.raise", key.name, reason)
    publish({"type": "alert", "key": key.name, "key_id": key.id, "risk": round(value, 3), "action": action})


def resume(db: Session) -> None:
    """Continue the replay where the stored history ends, so a restart does not rewrite the past."""
    last = db.scalar(select(func.max(RiskWindow.window_idx)))
    if last is not None:
        risk.engine().cursor = min(int(last), risk.engine().last_window)


def tick() -> int:
    with risk.engine().lock:  # the replay and a manual attack must not write the same window twice
        return _tick()


def _tick() -> int:
    window = risk.engine().advance()
    with SessionLocal() as db:
        # after the replay wraps around, points from the previous round must not appear as the latest ones
        db.execute(delete(RiskWindow).where(RiskWindow.window_idx >= window))
        policy = db.get(Policy, 1)
        keys = db.scalars(select(CryptoKey).where(CryptoKey.fleet_index.is_not(None), CryptoKey.status == "active")).all()
        for key in keys:
            decide(db, key, window, store_window(db, key, window), policy)
        db.commit()
    publish({"type": "tick", "window": window})
    return window


async def run() -> None:
    while True:
        await asyncio.sleep(config.LIVE_TICK_SECONDS)
        try:
            await asyncio.to_thread(tick)
        except Exception:  # the replay must survive a transient database error
            log.exception("tick failed")
