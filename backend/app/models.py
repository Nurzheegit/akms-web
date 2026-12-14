"""Relational model: users, keys, key versions, risk windows, alerts, audit events, policy."""
from datetime import datetime, timezone
from typing import List, Optional

from sqlalchemy import CheckConstraint, ForeignKey, Index, LargeBinary, String, UniqueConstraint, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base

ROLES = ("admin", "security_officer", "operator", "auditor")
KEY_STATUSES = ("active", "revoked", "destroyed")
ALERT_STATUSES = ("open", "acknowledged", "resolved")


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _in(column, values):
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class User(Base):
    __tablename__ = "users"
    __table_args__ = (CheckConstraint(_in("role", ROLES), name="ck_user_role"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True)
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(32))
    active: Mapped[bool] = mapped_column(default=True)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class CryptoKey(Base):
    __tablename__ = "keys"
    __table_args__ = (
        CheckConstraint(_in("status", KEY_STATUSES), name="ck_key_status"),
        CheckConstraint("criticality BETWEEN 1 AND 3", name="ck_key_criticality"),
        Index("ix_keys_status_criticality", "status", "criticality"),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True)
    service: Mapped[str] = mapped_column(String(32))
    criticality: Mapped[int] = mapped_column()
    status: Mapped[str] = mapped_column(String(16), default="active")
    fleet_index: Mapped[Optional[int]] = mapped_column()  # link to the telemetry stream of the replay
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    risk: Mapped[float] = mapped_column(default=0.0)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    rotated_at: Mapped[datetime] = mapped_column(default=utcnow)
    versions: Mapped[List["KeyVersion"]] = relationship(cascade="all, delete-orphan", order_by="KeyVersion.version")


class KeyVersion(Base):
    __tablename__ = "key_versions"
    __table_args__ = (
        UniqueConstraint("key_id", "version", name="uq_key_version"),
        CheckConstraint(_in("state", ("active", "decrypt_only", "destroyed")), name="ck_version_state"),
        # at most one active version per key, enforced by the database itself
        Index("uq_one_active_version", "key_id", unique=True, sqlite_where=text("state = 'active'"),
              postgresql_where=text("state = 'active'")),
    )
    id: Mapped[int] = mapped_column(primary_key=True)
    key_id: Mapped[int] = mapped_column(ForeignKey("keys.id", ondelete="CASCADE"))
    version: Mapped[int] = mapped_column()
    state: Mapped[str] = mapped_column(String(16), default="active")
    wrapped_material: Mapped[Optional[bytes]] = mapped_column(LargeBinary)  # AES-GCM envelope, never plaintext
    created_at: Mapped[datetime] = mapped_column(default=utcnow)


class RiskWindow(Base):
    __tablename__ = "risk_windows"
    __table_args__ = (UniqueConstraint("key_id", "window_idx", name="uq_risk_window"),
                      Index("ix_risk_key_window", "key_id", "window_idx"))
    id: Mapped[int] = mapped_column(primary_key=True)
    key_id: Mapped[int] = mapped_column(ForeignKey("keys.id", ondelete="CASCADE"))
    window_idx: Mapped[int] = mapped_column()
    ts: Mapped[datetime] = mapped_column()
    ops: Mapped[int] = mapped_column()
    failed_ratio: Mapped[float] = mapped_column()
    unique_ips: Mapped[int] = mapped_column()
    risk: Mapped[float] = mapped_column()
    attack: Mapped[bool] = mapped_column(default=False)  # simulator ground truth, shown for the demo only


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (CheckConstraint(_in("status", ALERT_STATUSES), name="ck_alert_status"),
                      Index("ix_alert_status_created", "status", "created_at"))
    id: Mapped[int] = mapped_column(primary_key=True)
    key_id: Mapped[int] = mapped_column(ForeignKey("keys.id", ondelete="CASCADE"))
    risk: Mapped[float] = mapped_column()
    action: Mapped[str] = mapped_column(String(16))  # alert | rotated
    reason: Mapped[str] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(16), default="open")
    handled_by: Mapped[Optional[int]] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    key: Mapped[CryptoKey] = relationship()


class AuditEvent(Base):
    __tablename__ = "audit_events"
    __table_args__ = (Index("ix_audit_action", "action"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    ts: Mapped[datetime] = mapped_column(default=utcnow)
    actor: Mapped[str] = mapped_column(String(64))
    action: Mapped[str] = mapped_column(String(48))
    target: Mapped[str] = mapped_column(String(120))
    detail: Mapped[str] = mapped_column(String(255), default="")
    prev_hash: Mapped[str] = mapped_column(String(64))
    hash: Mapped[str] = mapped_column(String(64))


class Policy(Base):
    __tablename__ = "policy"
    __table_args__ = (CheckConstraint("alert_threshold > 0 AND rotate_threshold >= alert_threshold AND rotate_threshold <= 1",
                                      name="ck_policy_thresholds"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    alert_threshold: Mapped[float] = mapped_column(default=0.10)
    rotate_threshold: Mapped[float] = mapped_column(default=0.35)
    auto_rotate: Mapped[bool] = mapped_column(default=True)
    cooldown_windows: Mapped[int] = mapped_column(default=8)
    max_age_days: Mapped[int] = mapped_column(default=90)
