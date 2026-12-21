import base64
import hashlib
import hmac
import re
import secrets
from pathlib import Path

from .config import MEDIA_ROOT, get_payment_secret

# Django-compatible PBKDF2-SHA256 password hashing so accounts work across
# both Django DRF and FastAPI when sharing db.sqlite3.
PBKDF2_ITERATIONS = 720000
_SALT_ALPHABET = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"


def hash_password(password: str, iterations: int = PBKDF2_ITERATIONS) -> str:
    salt = "".join(secrets.choice(_SALT_ALPHABET) for _ in range(22))
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    encoded = base64.b64encode(dk).decode("ascii").strip()
    return f"pbkdf2_sha256${iterations}${salt}${encoded}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not password or not stored_hash:
        return False
    parts = stored_hash.split("$")
    if len(parts) != 4 or parts[0] != "pbkdf2_sha256":
        return False
    try:
        iterations = int(parts[1])
    except ValueError:
        return False
    salt = parts[2]
    expected_b64 = parts[3]
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), iterations)
    actual_b64 = base64.b64encode(dk).decode("ascii").strip()
    return hmac.compare_digest(actual_b64, expected_b64)


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def issue_token_str() -> str:
    return f"mgpt_{secrets.token_urlsafe(32)}"


def sign_order_payment(order_id: str, payment_id: str) -> str:
    secret, _ = get_payment_secret()
    message = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_order_signature(order_id: str, payment_id: str, signature: str) -> bool:
    if not order_id or not payment_id or not signature:
        return False
    expected = sign_order_payment(order_id, payment_id)
    return hmac.compare_digest(expected, signature)


def sanitize_filename(name: str, default: str = "file.txt") -> str:
    base = Path(name or default).name
    cleaned = re.sub(r"[^a-zA-Z0-9._\- ]+", "_", base).strip()
    return cleaned or default


def safe_media_path(relative_or_name: str) -> Path | None:
    if not relative_or_name:
        return None
    normalized = relative_or_name.lstrip("/").replace("\\", "/")
    if normalized.startswith("media/"):
        normalized = normalized[len("media/") :]
    root = MEDIA_ROOT.resolve()
    candidate = (root / normalized).resolve()
    try:
        if not candidate.is_relative_to(root) or candidate == root:
            return None
    except AttributeError:
        if not str(candidate).startswith(str(root) + "/"):
            return None
    return candidate


def make_initials(name: str) -> str:
    parts = [p for p in (name or "MG").strip().split() if p]
    if not parts:
        return "MG"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()
