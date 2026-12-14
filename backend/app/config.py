"""Settings come from environment variables; secrets are never hard-coded."""
import base64
import os
import secrets


def _bool(name: str, default: str) -> bool:
    return os.getenv(name, default).lower() in ("1", "true", "yes")


DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./akms.db")
# Random per-process fallbacks keep local runs and tests working without committing any secret.
JWT_SECRET = os.getenv("JWT_SECRET") or secrets.token_urlsafe(32)
MASTER_KEY = base64.b64decode(os.getenv("MASTER_KEY") or base64.b64encode(secrets.token_bytes(32)))
DEMO_PASSWORD = os.getenv("DEMO_PASSWORD", "Demo-pass-2026")
COOKIE_SECURE = _bool("COOKIE_SECURE", "false")
# OWASP recommendation for PBKDF2-HMAC-SHA256; tests lower it to stay fast
PBKDF2_ITERATIONS = int(os.getenv("PBKDF2_ITERATIONS", "600000"))
TOKEN_MINUTES = int(os.getenv("TOKEN_MINUTES", "60"))
LIVE_TICK_SECONDS = float(os.getenv("LIVE_TICK_SECONDS", "6"))  # 0 disables the background replay
FLEET_KEYS = int(os.getenv("FLEET_KEYS", "24"))
MODEL_PATH = os.getenv("MODEL_PATH", os.path.join(os.path.dirname(__file__), "..", "model", "risk_engine.joblib"))
