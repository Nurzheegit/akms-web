"""Demo data: four role accounts and a fleet of keys with risk history."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import audit, config, crypto, live, risk
from .models import ROLES, CryptoKey, Policy, User
from .security import hash_password

PREFIX = {"web_app": "web-session", "batch_etl": "etl-datalake", "ci_signing": "ci-release-signing",
          "db_tde": "db-tde", "human_admin": "admin-vault", "legacy_rare": "legacy-archive"}


def seed(db: Session) -> None:
    if db.scalar(select(func.count(User.id))):
        return
    users = {role: User(username=role.split("_")[0] if role != "security_officer" else "officer", role=role,
                        password_hash=hash_password(config.DEMO_PASSWORD)) for role in ROLES}
    db.add_all(users.values())
    db.add(Policy(id=1))
    db.flush()
    engine = risk.engine()
    for i in range(config.FLEET_KEYS):
        p = engine.profile(i)
        key = CryptoKey(name=f"{PREFIX[p['service']]}-{i + 1:02d}", service=p["service"], criticality=p["criticality"],
                        fleet_index=i, owner_id=users["operator"].id)
        db.add(key)
        db.flush()
        crypto.new_version(db, key)
        for window in range(engine.cursor - 39, engine.cursor + 1):
            live.store_window(db, key, window)
    db.commit()
    audit.record(db, "system", "system.seed", "fleet", f"{config.FLEET_KEYS} keys")
