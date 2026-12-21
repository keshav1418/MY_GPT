import hashlib
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from rest_framework import authentication, exceptions

from .models import AuthToken


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def issue_token(user) -> tuple[str, AuthToken]:
    raw_token = f"mgpt_{secrets.token_urlsafe(32)}"
    ttl_days = getattr(settings, "MYGPT_TOKEN_TTL_DAYS", 30)
    expires_at = timezone.now() + timedelta(days=ttl_days)
    record = AuthToken.objects.create(
        token_hash=hash_token(raw_token),
        user=user,
        expires_at=expires_at,
    )
    return raw_token, record


def attach_session_cookie(request, response, raw_token: str, expires_at) -> None:
    cookie_name = getattr(settings, "MYGPT_SESSION_COOKIE_NAME", "mygpt_session")
    forwarded_proto = (request.META.get("HTTP_X_FORWARDED_PROTO") or "").split(",")[0].strip().lower()
    is_secure = request.is_secure() or forwarded_proto == "https"
    max_age = max(0, int((expires_at - timezone.now()).total_seconds()))
    response.set_cookie(
        key=cookie_name,
        value=raw_token,
        max_age=max_age,
        httponly=True,
        secure=is_secure,
        samesite="None" if is_secure else "Lax",
        path="/",
    )


def clear_session_cookie(request, response) -> None:
    cookie_name = getattr(settings, "MYGPT_SESSION_COOKIE_NAME", "mygpt_session")
    forwarded_proto = (request.META.get("HTTP_X_FORWARDED_PROTO") or "").split(",")[0].strip().lower()
    is_secure = request.is_secure() or forwarded_proto == "https"
    response.delete_cookie(
        key=cookie_name,
        path="/",
        samesite="None" if is_secure else "Lax",
    )


class BearerTokenAuthentication(authentication.BaseAuthentication):
    keyword = "Bearer"

    def _verify_cookie_origin(self, request) -> None:
        if request.method in {"GET", "HEAD", "OPTIONS"}:
            return
        origin = (request.META.get("HTTP_ORIGIN") or "").rstrip("/")
        if not origin:
            return
        allowed = set(getattr(settings, "CORS_ALLOWED_ORIGINS", []))
        regexes = getattr(settings, "CORS_ALLOWED_ORIGIN_REGEXES", [])
        host = request.META.get("HTTP_X_FORWARDED_HOST") or request.get_host()
        matches_host = origin.endswith(f"://{host}") if host else False
        matches_regex = any(re.match(pattern, origin) for pattern in regexes)
        if origin not in allowed and not matches_regex and not matches_host:
            raise exceptions.PermissionDenied("Cross-origin cookie request rejected.")

    def authenticate(self, request):
        raw_token = ""
        via_cookie = False

        header = authentication.get_authorization_header(request).decode("utf-8")
        if header and header.startswith(f"{self.keyword} "):
            raw_token = header[len(self.keyword) + 1 :].strip()
        else:
            cookie_name = getattr(settings, "MYGPT_SESSION_COOKIE_NAME", "mygpt_session")
            cookie_val = request.COOKIES.get(cookie_name, "").strip()
            if cookie_val:
                raw_token = cookie_val
                via_cookie = True

        if not raw_token:
            return None

        if via_cookie:
            self._verify_cookie_origin(request)

        token_hash = hash_token(raw_token)
        record = AuthToken.objects.select_related("user").filter(token_hash=token_hash).first()
        if not record:
            if via_cookie:
                return None
            raise exceptions.AuthenticationFailed("Invalid Bearer token.")
        if record.expires_at <= timezone.now():
            record.delete()
            if via_cookie:
                return None
            raise exceptions.AuthenticationFailed("Bearer token expired.")

        return (record.user, record)
