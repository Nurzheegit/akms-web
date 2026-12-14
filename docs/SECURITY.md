# Security review (OWASP Top 10, 2021)

A short review of what the code in `backend/app` does today (2026-12-14). It is a self-review of a thesis
prototype, not a penetration test. "Tested" means covered by `backend/tests`.

| Risk | In place | Missing or weak |
|---|---|---|
| A01 Broken access control | Server-side permission check per endpoint; role read from the database on every request; only operators use keys; admins cannot change their own role; CSRF header plus `SameSite=Strict` (tested) | An admin can create an operator or officer account with a password of their choosing and sign in as it, so separation of duties is procedural, not enforced. No per-key ownership: every operator can use every key |
| A02 Cryptographic failures | AES-256-GCM envelope encryption with key id and version as AAD; data keys stored only wrapped; PBKDF2-SHA256, 600,000 iterations by default | Master key is an environment variable (no KMS/HSM) and cannot be rotated. If `MASTER_KEY` is unset a random one is used, and existing keys become unreadable after a restart. No TLS in the app; `COOKIE_SECURE` defaults to false; no HSTS |
| A03 Injection | SQLAlchemy bound parameters; `LIKE` wildcards escaped (tested); Pydantic limits and patterns; CSP `default-src 'self'` | CSP allows inline styles |
| A04 Insecure design | Key state machine (destroy only after revoke); password re-entry for revoke; one active version enforced by a database index | No four-eyes approval for destroy, and destroy does not ask for the password again. Concurrent rotation of one key can end in HTTP 500 (the index rejects the second writer) |
| A05 Security misconfiguration | `nosniff`, `X-Frame-Options`, `Referrer-Policy`, CSP; generic 500 response; container runs as a non-root user; compose binds to 127.0.0.1 | `/docs` and `/openapi.json` are public and have no CSP. Demo accounts with a published default password are seeded into any empty database. No request body size limit at the server |
| A06 Vulnerable and outdated components | Version ranges in `requirements.txt` | Known advisories, see below. No lock file with hashes, no audit step in CI |
| A07 Identification and authentication | `HttpOnly` cookie with expiry; 5 failures per username and address per minute (tested); same message and hashing work for unknown users | No MFA or password change. Logout only deletes the cookie: a copied token stays valid until it expires. The limiter is in memory, per process, unbounded in size, and does not stop password spraying across usernames |
| A08 Software and data integrity | Hash-chained audit log detects edited and removed records (tested) | The chain has no secret or external anchor: anyone with database write access can rebuild it, and deleting the newest records is not detected. Fields are joined with `\|` without escaping. The model file is loaded with `joblib` (pickle) without a checksum |
| A09 Logging and monitoring | Logins, failures and key operations are audited; risk engine raises alerts | Denied requests (401/403), logout and reads are not audited. No log shipping. The audit lock is per process, so several workers could fork the chain |
| A10 SSRF | The application makes no outbound requests from user input | Nothing identified |

Also note: audit timestamps are stored without a time zone. With PostgreSQL this assumes the database session time
zone is UTC (the default of the image used here); another setting could break chain verification.

## Dependency audit

`pip-audit -r requirements.txt` (resolved with Python 3.9, 2026-12-14) reported 11 advisories in 3 packages:

| Package | Resolved | Advisories | Fixed in |
|---|---|---|---|
| cryptography | 46.0.7 | 4 | 48.0.1 to 50.0.0 |
| starlette (via FastAPI) | 0.49.3 | 5 | 1.0.1 to 1.3.1 |
| anyio | 4.12.1 | 2 | 4.14.2 |

The advisories were not analysed for whether this application is affected. The caps `cryptography<47` and
`fastapi<0.129` in `requirements.txt` block at least part of the upgrade. The Docker image uses Python 3.11, which
may resolve other versions; it was not audited.

A second run over the installed local virtualenv (`pip-audit`) also lists tooling and transitive packages
(msgpack, pip, pytest, requests, setuptools, urllib3 and others besides those above). pip, setuptools and pytest are
development tooling and are not application dependencies.

## Suggested order of work

1. Raise the dependency caps, run the tests, add `pip-audit` to CI.
2. Refuse to start without `MASTER_KEY` and `JWT_SECRET` outside development; force a change of demo passwords.
3. Serve behind TLS with secure cookies; revoke sessions on logout.
4. Anchor the audit chain head outside the database (or use an HMAC key); require a second person for destroy.
