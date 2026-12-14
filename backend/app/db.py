from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import StaticPool

from . import config


class Base(DeclarativeBase):
    pass


_sqlite = config.DATABASE_URL.startswith("sqlite")
_kw = {"connect_args": {"check_same_thread": False}} if _sqlite else {"pool_size": 10, "pool_pre_ping": True}
if config.DATABASE_URL.endswith(":memory:"):
    _kw["poolclass"] = StaticPool
engine = create_engine(config.DATABASE_URL, **_kw)

if _sqlite:
    @event.listens_for(engine, "connect")
    def _fk(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

SessionLocal = sessionmaker(engine, expire_on_commit=False)


def get_db():
    with SessionLocal() as session:
        yield session
