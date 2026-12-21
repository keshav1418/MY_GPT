import os
import secrets
from pathlib import Path
from urllib.parse import urlparse

BASE_DIR = Path(__file__).resolve().parent.parent


def _load_dotenv(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw_line in env_path.read_text(encoding="utf-8").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key and key not in os.environ:
            os.environ[key] = value


_load_dotenv(BASE_DIR / ".env")

_db_env = os.environ.get("SQLITE_DB_PATH", "db.sqlite3").strip() or "db.sqlite3"
DB_PATH = Path(_db_env) if os.path.isabs(_db_env) else (BASE_DIR / _db_env)
MEDIA_ROOT = (BASE_DIR / "media").resolve()
MEDIA_ROOT.mkdir(parents=True, exist_ok=True)

SESSION_COOKIE_NAME = os.environ.get("MYGPT_SESSION_COOKIE_NAME", "mygpt_session").strip() or "mygpt_session"
TOKEN_TTL_DAYS = int(os.environ.get("MYGPT_TOKEN_TTL_DAYS", "30") or "30")

_DEFAULT_ORIGINS = [
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:8000",
    "http://127.0.0.1:8000",
    "http://localhost:8001",
    "http://127.0.0.1:8001",
]

_raw_origins = os.environ.get("CORS_ALLOWED_ORIGINS") or os.environ.get("ALLOWED_ORIGINS") or ""
_origins: list[str] = []
for candidate in [*_DEFAULT_ORIGINS, *_raw_origins.split(",")]:
    cleaned = candidate.strip().rstrip("/")
    # Never allow wildcard origins with credentialed requests
    if not cleaned or cleaned == "*":
        continue
    parsed_c = urlparse(cleaned)
    if parsed_c.scheme in {"http", "https"} and parsed_c.netloc:
        norm = f"{parsed_c.scheme}://{parsed_c.netloc}"
        if norm not in _origins:
            _origins.append(norm)

_app_url = os.environ.get("APP_URL", "").strip().rstrip("/")
if _app_url and _app_url != "MY_APP_URL":
    parsed = urlparse(_app_url)
    if parsed.scheme in {"http", "https"} and parsed.netloc:
        app_origin = f"{parsed.scheme}://{parsed.netloc}"
        if app_origin not in _origins:
            _origins.append(app_origin)

CORS_ALLOWED_ORIGINS = _origins
CORS_ORIGIN_REGEX = r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$"

# LLM provider settings (strictly server-side environment variables)
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.environ.get("GEMINI_MODEL", "gemini-3.5-flash-lite").strip() or "gemini-3.5-flash-lite"
OPENAI_API_KEY = os.environ.get("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.environ.get("OPENAI_MODEL", "gpt-4o-mini").strip() or "gpt-4o-mini"
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "").strip()
GROQ_MODEL = os.environ.get("GROQ_MODEL", "llama-3.3-70b-versatile").strip() or "llama-3.3-70b-versatile"
OPENROUTER_API_KEY = os.environ.get("OPENROUTER_API_KEY", "").strip()
OPENROUTER_MODEL = (
    os.environ.get("OPENROUTER_MODEL", "meta-llama/llama-3.3-70b-instruct:free").strip()
    or "meta-llama/llama-3.3-70b-instruct:free"
)
FREE_LLM_BASE_URL = os.environ.get("FREE_LLM_BASE_URL", "https://flm.stonech.at/v1").strip()
FREE_LLM_API_KEY = os.environ.get("FREE_LLM_API_KEY", "flm_anonymous").strip()
FREE_LLM_MODEL = os.environ.get("FREE_LLM_MODEL", "auto").strip() or "auto"

# Razorpay checkout (ephemeral per-process fallback when unset in test mode)
RAZORPAY_KEY_ID = os.environ.get("RAZORPAY_KEY_ID", "").strip() or "rzp_test_simulated"
_RAZORPAY_SECRET_ENV = os.environ.get("RAZORPAY_KEY_SECRET", "").strip()
_EPHEMERAL_PAYMENT_SECRET = secrets.token_hex(32)


def get_payment_secret() -> tuple[str, bool]:
    if _RAZORPAY_SECRET_ENV:
        return _RAZORPAY_SECRET_ENV, False
    return _EPHEMERAL_PAYMENT_SECRET, True
