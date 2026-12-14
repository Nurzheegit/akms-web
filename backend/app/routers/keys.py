from typing import List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import audit, crypto, live, risk, security
from ..db import get_db
from ..models import CryptoKey, RiskWindow, User
from ..schemas import Decrypt, Encrypt, KeyCreate, KeyDetail, KeyPage, KeyUpdate, Revoke, RiskPoint

router = APIRouter(prefix="/api/keys", tags=["keys"])


def get_key(db: Session, key_id: int) -> CryptoKey:
    key = db.get(CryptoKey, key_id)
    if not key:
        raise HTTPException(404, "Key not found")
    return key


@router.get("", response_model=KeyPage)
def list_keys(search: str = Query("", max_length=80), status: Optional[Literal["active", "revoked", "destroyed"]] = None,
              criticality: Optional[int] = Query(None, ge=1, le=3), sort: Literal["risk", "name", "rotated_at"] = "risk",
              page: int = Query(1, ge=1), size: int = Query(10, ge=1, le=100),
              db: Session = Depends(get_db), _: User = Depends(security.require("keys:read"))):
    where = []
    if search:
        where.append(CryptoKey.name.icontains(search, autoescape=True))
    if status:
        where.append(CryptoKey.status == status)
    if criticality:
        where.append(CryptoKey.criticality == criticality)
    order = {"risk": CryptoKey.risk.desc(), "name": CryptoKey.name.asc(), "rotated_at": CryptoKey.rotated_at.desc()}[sort]
    total = db.scalar(select(func.count(CryptoKey.id)).where(*where))
    items = db.scalars(select(CryptoKey).where(*where).order_by(order, CryptoKey.id).offset((page - 1) * size).limit(size)).all()
    return {"items": items, "total": total, "page": page, "size": size}


@router.post("", response_model=KeyDetail, status_code=201)
def create_key(body: KeyCreate, db: Session = Depends(get_db), user: User = Depends(security.require("keys:create"))):
    key = CryptoKey(**body.model_dump(), owner_id=user.id)
    db.add(key)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A key with this name already exists")
    crypto.new_version(db, key)
    audit.record(db, user.username, "key.create", key.name)
    return key


@router.get("/{key_id}", response_model=KeyDetail)
def read_key(key_id: int, db: Session = Depends(get_db), _: User = Depends(security.require("keys:read"))):
    return get_key(db, key_id)


@router.patch("/{key_id}", response_model=KeyDetail)
def update_key(key_id: int, body: KeyUpdate, db: Session = Depends(get_db),
               user: User = Depends(security.require("keys:create"))):
    key = get_key(db, key_id)
    key.criticality = body.criticality
    audit.record(db, user.username, "key.update", key.name, f"criticality={body.criticality}")
    return key


@router.post("/{key_id}/rotate", response_model=KeyDetail)
def rotate(key_id: int, db: Session = Depends(get_db), user: User = Depends(security.require("keys:rotate"))):
    key = get_key(db, key_id)
    if key.status != "active":
        raise HTTPException(409, f"A {key.status} key cannot be rotated")
    version = crypto.new_version(db, key)
    audit.record(db, user.username, "key.rotate", key.name, f"manual, new version {version.version}")
    live.publish({"type": "key", "key_id": key.id})
    return key


@router.post("/{key_id}/revoke", response_model=KeyDetail)
def revoke(key_id: int, body: Revoke, db: Session = Depends(get_db),
           user: User = Depends(security.require("keys:revoke"))):
    bucket = f"reauth|{user.username}"
    security.limiter.check(bucket)
    if not security.verify_password(body.password, user.password_hash):
        security.limiter.fail(bucket)
        audit.record(db, user.username, "auth.reauth_failed", str(key_id))
        raise HTTPException(403, "Re-authentication failed")
    key = get_key(db, key_id)
    if key.status != "active":
        raise HTTPException(409, f"Key is already {key.status}")
    key.status = "revoked"
    audit.record(db, user.username, "key.revoke", key.name, body.reason)
    live.publish({"type": "key", "key_id": key.id})
    return key


@router.delete("/{key_id}", response_model=KeyDetail)
def destroy(key_id: int, db: Session = Depends(get_db), user: User = Depends(security.require("keys:destroy"))):
    key = get_key(db, key_id)
    if key.status != "revoked":
        raise HTTPException(409, "Only a revoked key can be destroyed")
    crypto.destroy(key)
    audit.record(db, user.username, "key.destroy", key.name, "key material erased")
    return key


@router.get("/{key_id}/risk", response_model=List[RiskPoint])
def risk_history(key_id: int, limit: int = Query(60, ge=1, le=400), db: Session = Depends(get_db),
                 _: User = Depends(security.require("keys:read"))):
    get_key(db, key_id)
    newest = select(RiskWindow).where(RiskWindow.key_id == key_id).order_by(RiskWindow.window_idx.desc()).limit(limit)
    rows = db.scalars(newest).all()
    return rows[::-1]


@router.post("/{key_id}/encrypt")
def encrypt(key_id: int, body: Encrypt, db: Session = Depends(get_db), user: User = Depends(security.require("keys:use"))):
    key = get_key(db, key_id)
    try:
        token = crypto.encrypt(key, body.plaintext)
    except crypto.CryptoError as e:
        raise HTTPException(409, str(e))
    audit.record(db, user.username, "key.encrypt", key.name)
    return {"ciphertext": token}


@router.post("/{key_id}/decrypt")
def decrypt(key_id: int, body: Decrypt, db: Session = Depends(get_db), user: User = Depends(security.require("keys:use"))):
    key = get_key(db, key_id)
    try:
        result = crypto.decrypt(key, body.ciphertext)
    except crypto.CryptoError as e:
        raise HTTPException(422, str(e))
    audit.record(db, user.username, "key.decrypt", key.name, f"version {result['version']}")
    return result


@router.post("/{key_id}/simulate-attack")
def simulate_attack(key_id: int, db: Session = Depends(get_db), user: User = Depends(security.require("demo:attack"))):
    key = get_key(db, key_id)
    if key.fleet_index is None or key.status != "active":
        raise HTTPException(409, "Attack simulation needs an active key with a telemetry stream")
    risk.engine().inject_attack(key.fleet_index)
    audit.record(db, user.username, "demo.attack", key.name, "synthetic attack injected")
    live.tick()
    db.expire_all()
    return {"risk": get_key(db, key_id).risk}
