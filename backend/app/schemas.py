from datetime import datetime
from typing import List, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class Login(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=128)


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    username: str
    role: str
    active: bool


class UserCreate(BaseModel):
    username: str = Field(min_length=3, max_length=64, pattern=r"^[a-zA-Z0-9_.-]+$")
    password: str = Field(min_length=10, max_length=128)
    role: Literal["admin", "security_officer", "operator", "auditor"]


class UserUpdate(BaseModel):
    role: Optional[Literal["admin", "security_officer", "operator", "auditor"]] = None
    active: Optional[bool] = None


class KeyCreate(BaseModel):
    name: str = Field(min_length=3, max_length=80, pattern=r"^[a-z0-9][a-z0-9-]+$")
    service: Literal["web_app", "batch_etl", "ci_signing", "db_tde", "human_admin", "legacy_rare"]
    criticality: int = Field(ge=1, le=3)


class KeyUpdate(BaseModel):
    criticality: int = Field(ge=1, le=3)


class VersionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    version: int
    state: str
    created_at: datetime


class KeyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    service: str
    criticality: int
    status: str
    risk: float
    created_at: datetime
    rotated_at: datetime


class KeyDetail(KeyOut):
    versions: List[VersionOut]


class KeyPage(BaseModel):
    items: List[KeyOut]
    total: int
    page: int
    size: int


class RiskPoint(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    window_idx: int
    ts: datetime
    ops: int
    failed_ratio: float
    unique_ips: int
    risk: float
    attack: bool


class Revoke(BaseModel):
    password: str = Field(min_length=1, max_length=128, description="Re-authentication for a high-risk operation")
    reason: str = Field(min_length=5, max_length=200)


class Encrypt(BaseModel):
    plaintext: str = Field(min_length=1, max_length=4000)


class Decrypt(BaseModel):
    ciphertext: str = Field(min_length=10, max_length=8000)


class AlertOut(BaseModel):
    id: int
    key_id: int
    key_name: str
    risk: float
    action: str
    reason: str
    status: str
    created_at: datetime


class AlertPage(BaseModel):
    items: List[AlertOut]
    total: int
    page: int
    size: int


class AlertUpdate(BaseModel):
    status: Literal["acknowledged", "resolved"]


class AuditOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    ts: datetime
    actor: str
    action: str
    target: str
    detail: str
    hash: str


class AuditPage(BaseModel):
    items: List[AuditOut]
    total: int
    page: int
    size: int


class PolicyModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    alert_threshold: float = Field(gt=0, le=1)
    rotate_threshold: float = Field(gt=0, le=1)
    auto_rotate: bool
    cooldown_windows: int = Field(ge=1, le=100)
    max_age_days: int = Field(ge=1, le=730)
