#!/usr/bin/env python3
"""Reproducible performance investigation. Prints Markdown; run with the backend virtualenv.

    backend/.venv/bin/python scripts/bench.py http://127.0.0.1:8000   # latency of a running server + before/after
    backend/.venv/bin/python scripts/bench.py                         # before/after only (in-process, in-memory SQLite)
"""
import argparse
import logging
import os
import platform
import statistics
import sys
import time
from pathlib import Path

import httpx

HEADERS = {"X-Requested-With": "akms"}
EXTRA_KEYS = 20000


def measure(client, path: str, n: int, warmup: int = 10) -> tuple:
    samples = []
    for i in range(n + warmup):
        started = time.perf_counter()
        response = client.get(path)
        elapsed = (time.perf_counter() - started) * 1000
        response.raise_for_status()
        if i >= warmup:
            samples.append(elapsed)
    return statistics.median(samples), statistics.quantiles(samples, n=100, method="inclusive")[94]


def login(client, username: str, password: str) -> None:
    client.post("/api/auth/login", json={"username": username, "password": password}, headers=HEADERS).raise_for_status()


def table(title: str, rows: list) -> None:
    print(f"\n### {title}\n\n| Case | p50, ms | p95, ms |\n|---|---|---|")
    for name, (p50, p95) in rows:
        print(f"| {name} | {p50:.2f} | {p95:.2f} |")


def remote(args) -> None:
    with httpx.Client(base_url=args.base_url, timeout=30) as client:
        login(client, args.user, args.password)
        rows = [(f"GET {p}", measure(client, p, args.requests)) for p in ("/api/dashboard", "/api/keys")]
    table(f"Running server, {args.requests} sequential requests per endpoint", rows)


def in_process(args) -> None:
    os.environ.update(DATABASE_URL="sqlite:///:memory:", LIVE_TICK_SECONDS="0", PBKDF2_ITERATIONS="1000",
                      DEMO_PASSWORD=args.password)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
    from fastapi.testclient import TestClient
    from sqlalchemy import insert, text

    from app.db import engine
    from app.main import app
    from app.models import CryptoKey
    from app.routers import ops

    logging.getLogger("httpx").setLevel(logging.WARNING)
    n = args.requests

    def dashboard(client, label: str) -> list:
        rows = []
        for name, seconds in (("cache disabled", 0), ("cache 2 s", 2.0)):
            ops.CACHE_SECONDS = seconds
            ops._cache.update(at=0.0, value=None)
            rows.append((f"{label}, {name}", measure(client, "/api/dashboard", n)))
        return rows

    with TestClient(app) as client:
        login(client, "officer", args.password)
        rows = dashboard(client, "24 keys")
        with engine.begin() as conn:
            conn.execute(insert(CryptoKey), [
                {"name": f"bench-{i:05d}", "service": ("web_app", "batch_etl", "db_tde")[i % 3], "criticality": i // 7 % 3 + 1,
                 "status": "revoked" if i % 50 == 0 else "active", "owner_id": 1, "risk": (i * 7919 % 10007) / 10007}
                for i in range(EXTRA_KEYS)])
        total = EXTRA_KEYS + 24
        table(f"Dashboard cache, {n} requests per case", rows + dashboard(client, f"{total} keys"))

        queries = [("status=revoked&criticality=3 (selective, under 1 % of rows)", "?status=revoked&criticality=3"),
                   ("status=active&criticality=2 (about a third of rows)", "?status=active&criticality=2"),
                   ("no filter", "")]
        rows, plans = [], []
        for index in (False, True):
            with engine.begin() as conn:
                conn.execute(text("DROP INDEX IF EXISTS ix_keys_status_criticality"))
                if index:
                    conn.execute(text("CREATE INDEX ix_keys_status_criticality ON keys (status, criticality)"))
                conn.execute(text("ANALYZE"))
                plan = conn.execute(text("EXPLAIN QUERY PLAN SELECT count(id) FROM keys "
                                         "WHERE status = 'revoked' AND criticality = 3")).all()
            label = "with index" if index else "without index"
            plans.append(f"- {label}: `{'; '.join(r[-1] for r in plan)}`")
            rows += [(f"{q}, {label}", measure(client, f"/api/keys{params}", n)) for q, params in queries]
        table(f"GET /api/keys over {total} keys, {n} requests per case", sorted(rows, key=lambda r: r[0].rsplit(",", 1)[0]))
        print("\nQuery plan of the selective count:\n" + "\n".join(plans))


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("base_url", nargs="?", help="running server to measure")
    parser.add_argument("--user", default="officer")
    parser.add_argument("--password", default=os.getenv("DEMO_PASSWORD", "Demo-pass-2026"))
    parser.add_argument("--requests", type=int, default=300)
    args = parser.parse_args()
    print(f"Python {platform.python_version()}, {platform.system()} {platform.machine()}")
    if args.base_url:
        remote(args)
    in_process(args)


if __name__ == "__main__":
    main()
