"""Tamper-evident audit log: every record stores the hash of the previous one."""
import hashlib
import threading

from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import AuditEvent, utcnow

GENESIS = "0" * 64
_lock = threading.Lock()


def _digest(prev: str, ts, actor: str, action: str, target: str, detail: str) -> str:
    stamp = ts.replace(tzinfo=None).isoformat()
    return hashlib.sha256("|".join([prev, stamp, actor, action, target, detail]).encode()).hexdigest()


def record(db: Session, actor: str, action: str, target: str, detail: str = "") -> None:
    """Adds an event and commits it together with the caller's pending changes (atomic)."""
    with _lock:
        last = db.scalar(select(AuditEvent.hash).order_by(AuditEvent.id.desc()).limit(1)) or GENESIS
        ts = utcnow()
        db.add(AuditEvent(ts=ts, actor=actor, action=action, target=target, detail=detail[:255], prev_hash=last,
                          hash=_digest(last, ts, actor, action, target, detail[:255])))
        db.commit()


def verify(db: Session) -> dict:
    prev, count = GENESIS, 0
    for e in db.scalars(select(AuditEvent).order_by(AuditEvent.id)):
        if e.prev_hash != prev or e.hash != _digest(prev, e.ts, e.actor, e.action, e.target, e.detail):
            return {"valid": False, "checked": count, "broken_at": e.id}
        prev, count = e.hash, count + 1
    return {"valid": True, "checked": count, "broken_at": None}
