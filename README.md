# AKMS: Adaptive Key Management System

Capstone project, Advanced Web-Technologies. Nurzhigit Asubaev, group SE-253M.

A web system that manages AES-256 keys and uses a machine-learning risk score to decide when a key must be rotated. It is the web part of the author's master's thesis; the model comes from the companion ML project.

## Run

Docker Desktop is the only requirement.

```bash
./start.sh        # Windows: start.bat
```

Open http://localhost:8090. API reference (OpenAPI): http://localhost:8090/docs

| Demo account | Role | Can do |
|---|---|---|
| officer | security officer | rotate, revoke, destroy, policy, alerts, audit |
| operator | operator | create, rotate, encrypt/decrypt, alerts |
| auditor | auditor | read-only, audit log |
| admin | administrator | users only, plus key creation |

Password: `DEMO_PASSWORD` in `.env` (default `Demo-pass-2026`). Secrets are generated on first start and never committed.

The interface is available in Russian and English (switch in the header).

## Demo scenario

1. Sign in as `operator`, open any key, press **Encrypt**.
2. Press **Simulate attack**: the risk score rises, the key is rotated automatically.
3. Press **Decrypt**: the old ciphertext is still readable with version 1 (decrypt only).
4. Sign in as `officer`: handle the alert, verify the audit log integrity.

## Architecture

```
React + TypeScript SPA ──REST / SSE──> FastAPI ──> PostgreSQL
                                          └──> risk engine (scikit-learn model)
```

One application container (API and static SPA) and one database container.

## Develop and test

```bash
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/pytest -q && .venv/bin/ruff check .
cd ../frontend && npm ci && npm run dev     # proxies /api to localhost:8000
```

## CI/CD

- `.github/workflows/ci.yml`: on every push and pull request: backend lint and tests, frontend lint and type-checked build, Docker image build.
- `.github/workflows/release.yml`: on a `v*` tag or manual run: builds the image and publishes it to GitHub Container Registry. Nothing is deployed to a server.

## Documents

`docs/report.pdf`, `docs/slides.pdf`, `docs/PERFORMANCE.md`, `docs/SECURITY.md`.

## Data, attributions, AI assistance

Telemetry is **synthetic** (seeded simulator in `backend/app/ml`); no real user data. Libraries: FastAPI, SQLAlchemy, cryptography, PyJWT, scikit-learn, pandas, NumPy, React, React Router, Mantine, Recharts, Tabler Icons, i18next (all MIT), Vite; font Inter (SIL OFL). Claude (Anthropic, Claude Code) was used as an assistant for code, tests and documents.
