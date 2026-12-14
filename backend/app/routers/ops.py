"""Alerts, audit log, dashboard aggregation, policy, users and the event stream."""
import asyncio
import json
import time
from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from .. import audit, live, risk, security
from ..db import get_db
from ..models import Alert, AuditEvent, CryptoKey, Policy, User
from ..schemas import AlertOut, AlertPage, AlertUpdate, AuditPage, PolicyModel, UserCreate, UserOut, UserUpdate

router = APIRouter(prefix="/api")
_cache = {"at": 0.0, "value": None}
CACHE_SECONDS = 2.0


def _alert(a: Alert) -> dict:
    return {"id": a.id, "key_id": a.key_id, "key_name": a.key.name, "risk": a.risk, "action": a.action,
            "reason": a.reason, "status": a.status, "created_at": a.created_at}


@router.get("/alerts", response_model=AlertPage, tags=["alerts"])
def alerts(status: Optional[Literal["open", "acknowledged", "resolved"]] = None, page: int = Query(1, ge=1),
           size: int = Query(10, ge=1, le=100), db: Session = Depends(get_db),
           _: User = Depends(security.require("keys:read"))):
    where = [Alert.status == status] if status else []
    total = db.scalar(select(func.count(Alert.id)).where(*where))
    rows = db.scalars(select(Alert).options(joinedload(Alert.key)).where(*where).order_by(Alert.id.desc())
                      .offset((page - 1) * size).limit(size)).all()
    return {"items": [_alert(a) for a in rows], "total": total, "page": page, "size": size}


@router.patch("/alerts/{alert_id}", response_model=AlertOut, tags=["alerts"])
def handle_alert(alert_id: int, body: AlertUpdate, db: Session = Depends(get_db),
                 user: User = Depends(security.require("alerts:handle"))):
    alert = db.get(Alert, alert_id)
    if not alert:
        raise HTTPException(404, "Alert not found")
    if alert.status == "resolved":
        raise HTTPException(409, "Alert is already resolved")
    alert.status, alert.handled_by = body.status, user.id
    audit.record(db, user.username, f"alert.{body.status}", alert.key.name, f"alert {alert.id}")
    return _alert(alert)


@router.get("/audit", response_model=AuditPage, tags=["audit"])
def audit_log(action: str = Query("", max_length=48), actor: str = Query("", max_length=64), page: int = Query(1, ge=1),
              size: int = Query(20, ge=1, le=100), db: Session = Depends(get_db),
              _: User = Depends(security.require("audit:read"))):
    where = []
    if action:
        where.append(AuditEvent.action.startswith(action, autoescape=True))
    if actor:
        where.append(AuditEvent.actor == actor)
    total = db.scalar(select(func.count(AuditEvent.id)).where(*where))
    rows = db.scalars(select(AuditEvent).where(*where).order_by(AuditEvent.id.desc()).offset((page - 1) * size).limit(size)).all()
    return {"items": rows, "total": total, "page": page, "size": size}


@router.get("/audit/verify", tags=["audit"])
def audit_verify(db: Session = Depends(get_db), _: User = Depends(security.require("audit:read"))):
    return audit.verify(db)


@router.get("/dashboard", tags=["dashboard"])
def dashboard(db: Session = Depends(get_db), _: User = Depends(security.require("keys:read"))):
    """Aggregated in SQL and cached for two seconds: many open dashboards cause one set of queries."""
    now = time.monotonic()
    if _cache["value"] is None or now - _cache["at"] > CACHE_SECONDS:
        policy = db.get(Policy, 1)
        total, active, revoked, high = db.execute(select(
            func.count(CryptoKey.id),
            func.sum(case((CryptoKey.status == "active", 1), else_=0)),
            func.sum(case((CryptoKey.status == "revoked", 1), else_=0)),
            func.sum(case((CryptoKey.risk >= policy.alert_threshold, 1), else_=0)))).one()
        by_service = db.execute(select(CryptoKey.service, func.count(CryptoKey.id), func.max(CryptoKey.risk))
                                .group_by(CryptoKey.service).order_by(CryptoKey.service)).all()
        open_alerts = db.scalar(select(func.count(Alert.id)).where(Alert.status == "open"))
        rotations = db.scalar(select(func.count(AuditEvent.id)).where(AuditEvent.action == "key.rotate"))
        _cache["value"] = {"keys": total, "active": active or 0, "revoked": revoked or 0, "high_risk": high or 0,
                           "open_alerts": open_alerts, "rotations": rotations,
                           "services": [{"service": s, "keys": n, "max_risk": m} for s, n, m in by_service]}
        _cache["at"] = now
    return _cache["value"]


@router.get("/model", tags=["dashboard"])
def model_info(_: User = Depends(security.require("keys:read"))):
    imp = sorted(risk.engine().importance.items(), key=lambda kv: -kv[1])[:8]
    return {"algorithm": "HistGradientBoostingClassifier + isotonic calibration",
            "features": len(risk.engine().features), "importance": [{"feature": f, "value": v} for f, v in imp]}


@router.get("/policy", response_model=PolicyModel, tags=["policy"])
def read_policy(db: Session = Depends(get_db), _: User = Depends(security.require("keys:read"))):
    return db.get(Policy, 1)


@router.put("/policy", response_model=PolicyModel, tags=["policy"])
def write_policy(body: PolicyModel, db: Session = Depends(get_db), user: User = Depends(security.require("policy:write"))):
    if body.rotate_threshold < body.alert_threshold:
        raise HTTPException(422, "Rotation threshold must not be below the alert threshold")
    policy = db.get(Policy, 1)
    for field, value in body.model_dump().items():
        setattr(policy, field, value)
    audit.record(db, user.username, "policy.update", "policy", str(body.model_dump()))
    return policy


@router.get("/users", response_model=List[UserOut], tags=["users"])
def users(db: Session = Depends(get_db), _: User = Depends(security.require("users:manage"))):
    return db.scalars(select(User).order_by(User.id)).all()


@router.post("/users", response_model=UserOut, status_code=201, tags=["users"])
def create_user(body: UserCreate, db: Session = Depends(get_db), admin: User = Depends(security.require("users:manage"))):
    user = User(username=body.username, role=body.role, password_hash=security.hash_password(body.password))
    db.add(user)
    try:
        audit.record(db, admin.username, "user.create", body.username, body.role)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Username is taken")
    return user


@router.patch("/users/{user_id}", response_model=UserOut, tags=["users"])
def update_user(user_id: int, body: UserUpdate, db: Session = Depends(get_db),
                admin: User = Depends(security.require("users:manage"))):
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    if user.id == admin.id:
        raise HTTPException(409, "You cannot change your own role or disable yourself")
    for field, value in body.model_dump(exclude_none=True).items():
        setattr(user, field, value)
    audit.record(db, admin.username, "user.update", user.username, str(body.model_dump(exclude_none=True)))
    return user


@router.get("/events", tags=["events"])
async def events(request: Request, _: None = Depends(security.require_for_stream("keys:read"))):
    """Server-Sent Events: the browser reconnects automatically if the connection drops."""
    queue = live.subscribe()

    async def stream():
        try:
            yield "retry: 3000\n\n"
            while not await request.is_disconnected():
                try:
                    message = await asyncio.wait_for(queue.get(), timeout=15)
                    yield f"data: {json.dumps(message)}\n\n"
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
        finally:
            live.unsubscribe(queue)

    return StreamingResponse(stream(), media_type="text/event-stream", headers={"Cache-Control": "no-cache"})
