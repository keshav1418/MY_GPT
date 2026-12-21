import hashlib
import hmac
import secrets

from django.conf import settings

_EPHEMERAL_TEST_SECRET = secrets.token_hex(32)


def get_payment_secret() -> tuple[str, bool]:
    configured = getattr(settings, "RAZORPAY_KEY_SECRET", "").strip()
    if configured:
        return configured, False
    return _EPHEMERAL_TEST_SECRET, True


def sign_order_payment(order_id: str, payment_id: str) -> str:
    secret, _ = get_payment_secret()
    message = f"{order_id}|{payment_id}".encode("utf-8")
    return hmac.new(secret.encode("utf-8"), message, hashlib.sha256).hexdigest()


def verify_order_signature(order_id: str, payment_id: str, signature: str) -> bool:
    expected = sign_order_payment(order_id, payment_id)
    return hmac.compare_digest(expected, signature)
