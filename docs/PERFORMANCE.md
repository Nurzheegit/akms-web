# Performance investigation

Measured on 2026-12-14 on an Apple M5, macOS (arm64), Python 3.9.6, **SQLite**. The Docker deployment uses
Python 3.11 and PostgreSQL 16; these numbers were not measured there and must not be read as production figures.

## Method

Reproduce with `scripts/bench.py` (300 requests per case after 10 warm-up requests, sent one at a time):

```sh
cd backend
DATABASE_URL=sqlite:////tmp/bench.db LIVE_TICK_SECONDS=0 .venv/bin/uvicorn app.main:app --port 8765 &
.venv/bin/python ../scripts/bench.py http://127.0.0.1:8765
```

- Running server: uvicorn on localhost, seeded fleet of 24 keys, background replay disabled.
- Before/after: FastAPI `TestClient` in the same process with in-memory SQLite, so there is no network or disk I/O.
  `CACHE_SECONDS` is switched between 0 and 2; 20,000 keys are bulk-inserted (2 % revoked); the index
  `ix_keys_status_criticality` is dropped and re-created, followed by `ANALYZE`.
- The whole script was run twice. The tables show the first run; the second is given where it differs materially.

## Results

Running server:

| Endpoint | p50, ms | p95, ms | p50 / p95, run 2 |
|---|---|---|---|
| GET /api/dashboard | 1.42 | 1.89 | 1.24 / 1.37 |
| GET /api/keys | 1.65 | 1.86 | 1.66 / 1.80 |

Dashboard cache (in-process):

| Case | p50, ms | p95, ms |
|---|---|---|
| 24 keys, cache disabled | 1.72 | 1.88 |
| 24 keys, cache 2 s | 1.17 | 1.29 |
| 20,024 keys, cache disabled | 5.23 | 5.43 |
| 20,024 keys, cache 2 s | 1.18 | 1.32 |

GET /api/keys over 20,024 keys (in-process, p50 / p95 in ms):

| Filter | Without index | With index | Run 2: without -> with (p50) |
|---|---|---|---|
| none | 2.35 / 2.94 | 2.32 / 2.56 | 2.32 -> 2.33 |
| status=active&criticality=2 (about a third of rows) | 3.07 / 3.33 | 2.45 / 2.69 | 2.79 -> 2.16 |
| status=revoked&criticality=3 (under 1 % of rows) | 2.39 / 2.56 | 1.92 / 2.43 | 2.43 -> 1.65 |

The query plan of the filtered count changes from `SCAN keys` to
`SEARCH keys USING COVERING INDEX ix_keys_status_criticality (status=? AND criticality=?)`.

## Interpretation

- **Cache:** with 20k keys it lowers the dashboard median from 5.2 to 1.2 ms (about 4.4 times). With the 24-key demo
  fleet the saving is about 0.5 ms, which no user would notice. The remaining 1.2 ms is mostly request handling
  and the session user lookup. The price is data up to 2 s old; writes do not invalidate the cache.
- **Index:** filtered listing gains roughly 0.5-0.8 ms at p50 (about 20-30 %). The unfiltered default listing gains
  nothing, as expected: the index does not cover it, and `ORDER BY risk` still sorts the whole table. An index on
  `risk` would be the next candidate; it was not implemented or measured, and `risk` is rewritten on every tick.
- At this scale every case stays in single-digit milliseconds, so neither change is a bottleneck fix.

## Not measured

Concurrent load and throughput, PostgreSQL, network latency, login cost with 600,000 PBKDF2 iterations, the SSE
fan-out, and the model-scoring tick. The cache matters most under concurrency, which this sequential test does not show.
