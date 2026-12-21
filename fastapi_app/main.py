import json
import re
import secrets
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, Response, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse

from . import config, db
from .llm import generate_reply, get_provider_statuses
from .security import (
    hash_password,
    hash_token,
    make_initials,
    safe_media_path,
    sanitize_filename,
    sign_order_payment,
    verify_order_signature,
    verify_password,
)

ALLOWED_UPLOAD_EXTENSIONS = {
    ".png", ".jpg", ".jpeg", ".webp", ".gif",
    ".mp4", ".webm", ".mov", ".m4v", ".ogg",
    ".mp3", ".wav", ".m4a", ".aac", ".flac",
    ".txt", ".md", ".csv", ".json", ".pdf",
    ".ts", ".tsx", ".js", ".jsx", ".py", ".sql",
}
AUDIO_EXTENSIONS = {".mp3", ".wav", ".m4a", ".aac", ".flac"}
VIDEO_EXTENSIONS = {".mp4", ".webm", ".mov", ".m4v", ".ogg"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
_ORIGIN_REGEX = re.compile(config.CORS_ORIGIN_REGEX)


def _classify_category(name: str, mime: str) -> str:
    ext = Path(name or "").suffix.lower()
    if (mime or "").startswith("image/") or ext in IMAGE_EXTENSIONS:
        return "image"
    if (mime or "").startswith("audio/") or ext in AUDIO_EXTENSIONS:
        return "audio"
    if (mime or "").startswith("video/") or ext in VIDEO_EXTENSIONS:
        return "video"
    if ext in {".csv", ".json", ".sql"}:
        return "data"
    if ext in {".ts", ".tsx", ".js", ".jsx", ".py"}:
        return "code"
    return "document"


def _is_https(request: Request) -> bool:
    proto = (request.headers.get("x-forwarded-proto") or "").split(",")[0].strip().lower()
    return request.url.scheme == "https" or proto == "https"


def _attach_session_cookie(request: Request, response: Response, raw_token: str, expires_at_iso: str) -> None:
    secure = _is_https(request)
    exp = db.parse_iso(expires_at_iso)
    max_age = max(0, int((exp - datetime.now(timezone.utc)).total_seconds())) if exp else config.TOKEN_TTL_DAYS * 86400
    response.set_cookie(
        key=config.SESSION_COOKIE_NAME,
        value=raw_token,
        max_age=max_age,
        httponly=True,
        secure=secure,
        samesite="none" if secure else "lax",
        path="/",
    )


def _clear_session_cookie(request: Request, response: Response) -> None:
    secure = _is_https(request)
    response.delete_cookie(
        key=config.SESSION_COOKIE_NAME,
        path="/",
        samesite="none" if secure else "lax",
    )


def _verify_cookie_origin(request: Request) -> None:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return
    origin = (request.headers.get("origin") or "").rstrip("/")
    if not origin:
        return
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or ""
    matches_host = origin.endswith(f"://{host}") if host else False
    if (
        origin not in config.CORS_ALLOWED_ORIGINS
        and not _ORIGIN_REGEX.match(origin)
        and not matches_host
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cross-origin cookie request rejected.",
        )


def _sse_event(event: str, payload: dict[str, Any]) -> bytes:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n".encode("utf-8")


async def _read_json(request: Request) -> dict[str, Any]:
    try:
        data = await request.json()
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


@asynccontextmanager
async def lifespan(_app: FastAPI):
    db.ensure_schema()
    db.ensure_catalog()
    yield


app = FastAPI(
    title="MyGPT FastAPI Backend",
    description="FastAPI backend sharing SQLite3 (db.sqlite3) with Django DRF and fixed CORS.",
    version="1.0.0",
    lifespan=lifespan,
    redirect_slashes=False,
)

# Non-wildcard CORS with credentials enabled for React, Django, and FastAPI local ports
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ALLOWED_ORIGINS,
    allow_origin_regex=config.CORS_ORIGIN_REGEX,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Accept",
        "Accept-Encoding",
        "Authorization",
        "Cache-Control",
        "Content-Type",
        "Origin",
        "Pragma",
        "User-Agent",
        "X-CSRFToken",
        "X-Requested-With",
    ],
    expose_headers=["Content-Disposition"],
    max_age=86400,
)


@app.middleware("http")
async def security_and_slash_headers(request: Request, call_next):
    path = request.scope.get("path", "")
    if path.startswith("/api/") and len(path) > 5 and path.endswith("/"):
        normalized = path.rstrip("/")
        request.scope["path"] = normalized
        request.scope["raw_path"] = normalized.encode("utf-8")
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    return response


def require_auth(request: Request) -> dict[str, Any]:
    raw_token = ""
    via_cookie = False

    auth_header = request.headers.get("authorization") or ""
    if auth_header.startswith("Bearer "):
        raw_token = auth_header[7:].strip()
    else:
        cookie_val = (request.cookies.get(config.SESSION_COOKIE_NAME) or "").strip()
        if cookie_val:
            raw_token = cookie_val
            via_cookie = True

    if not raw_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required.")

    if via_cookie:
        _verify_cookie_origin(request)

    token_hash = hash_token(raw_token)
    with db.get_conn() as conn:
        row = conn.execute(
            """
            SELECT t.id AS token_id, t.expires_at, u.id AS user_id, u.email, u.username, u.is_active
            FROM api_authtoken t
            JOIN auth_user u ON u.id = t.user_id
            WHERE t.token_hash = ?
            """,
            (token_hash,),
        ).fetchone()
        if not row or not row["is_active"]:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Bearer token.")
        exp = db.parse_iso(row["expires_at"])
        if exp and exp <= datetime.now(timezone.utc):
            conn.execute("DELETE FROM api_authtoken WHERE id = ?", (row["token_id"],))
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Bearer token expired.")

        return {
            "user_id": int(row["user_id"]),
            "email": row["email"] or row["username"],
            "token_id": int(row["token_id"]),
            "token_hash": token_hash,
        }


# ---------- Safe Media Serving ----------

@app.get("/media/{file_path:path}")
def serve_media(file_path: str):
    target = safe_media_path(file_path)
    if target is None or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    return FileResponse(path=str(target), headers={"X-Content-Type-Options": "nosniff"})


# ---------- Health & Bootstrap ----------

@app.get("/api/health")
def health():
    db.ensure_schema()
    db.ensure_catalog()
    _, test_mode = config.get_payment_secret()
    providers = get_provider_statuses()
    active = next((p for p in providers if p["configured"]), None)
    with db.get_conn() as conn:
        plans_count = conn.execute("SELECT COUNT(*) FROM api_plan").fetchone()[0]
        plugins_count = conn.execute("SELECT COUNT(*) FROM api_plugin").fetchone()[0]
        users_count = conn.execute("SELECT COUNT(*) FROM auth_user").fetchone()[0]
    return {
        "status": "ok",
        "backend": "fastapi",
        "database": "sqlite3",
        "db_path": str(config.DB_PATH.name),
        "active_provider": f"{active['label']} ({active['model']})" if active else "None configured",
        "providers": providers,
        "payment_mode": "simulated_test" if test_mode else "razorpay_live",
        "counts": {
            "plans": int(plans_count),
            "plugins": int(plugins_count),
            "users": int(users_count),
        },
    }


@app.get("/api/bootstrap")
def bootstrap(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        return db.build_bootstrap(conn, auth["user_id"], get_provider_statuses())


# ---------- Authentication ----------

@app.post("/api/auth/signup", status_code=201)
async def signup(request: Request):
    data = await _read_json(request)
    name = str(data.get("name", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    if not name or not email or "@" not in email or len(password) < 8:
        raise HTTPException(status_code=400, detail="Provide name, valid email, and password (min 8 chars).")

    with db.get_conn() as conn:
        exists = conn.execute("SELECT id FROM auth_user WHERE username = ? OR email = ?", (email, email)).fetchone()
        if exists:
            raise HTTPException(status_code=409, detail="Email already registered.")
        user_id, profile = db.create_user(conn, name=name, email=email, password=password, auth_provider="email")
        raw_token, _tid, expires_at = db.issue_auth_token(conn, user_id)
        boot = db.build_bootstrap(conn, user_id, get_provider_statuses())

    response = JSONResponse({"token": raw_token, "user": profile, "bootstrap": boot}, status_code=201)
    _attach_session_cookie(request, response, raw_token, expires_at)
    return response


@app.post("/api/auth/login")
async def login(request: Request):
    data = await _read_json(request)
    email = str(data.get("email", "")).strip().lower()
    password = str(data.get("password", ""))
    with db.get_conn() as conn:
        user = conn.execute(
            "SELECT id, password, email, username, is_active FROM auth_user WHERE username = ? OR email = ?",
            (email, email),
        ).fetchone()
        if not user or not user["is_active"] or not verify_password(password, user["password"]):
            raise HTTPException(status_code=401, detail="Invalid email or password.")
        user_id = int(user["id"])
        profile = db.ensure_user_defaults(conn, user_id)
        raw_token, _tid, expires_at = db.issue_auth_token(conn, user_id)
        boot = db.build_bootstrap(conn, user_id, get_provider_statuses())

    response = JSONResponse({"token": raw_token, "user": profile, "bootstrap": boot})
    _attach_session_cookie(request, response, raw_token, expires_at)
    return response


@app.post("/api/auth/oauth")
async def oauth(request: Request):
    data = await _read_json(request)
    provider = str(data.get("provider", "google")).strip().lower()
    email = str(data.get("email", "")).strip().lower()
    name = str(data.get("name", "")).strip() or (email.split("@")[0].title() if email else "")
    if provider not in {"google", "microsoft", "apple"} or not email or "@" not in email:
        raise HTTPException(status_code=400, detail="Valid provider and email required.")

    with db.get_conn() as conn:
        existing = conn.execute(
            "SELECT id FROM auth_user WHERE username = ? OR email = ?",
            (email, email),
        ).fetchone()
        if existing:
            user_id = int(existing["id"])
            profile = db.ensure_user_defaults(conn, user_id, display_name=name, auth_provider=provider)
        else:
            user_id, profile = db.create_user(
                conn,
                name=name or "Workspace User",
                email=email,
                password=secrets.token_urlsafe(32),
                auth_provider=provider,
            )
        raw_token, _tid, expires_at = db.issue_auth_token(conn, user_id)
        boot = db.build_bootstrap(conn, user_id, get_provider_statuses())

    response = JSONResponse({"token": raw_token, "user": profile, "bootstrap": boot})
    _attach_session_cookie(request, response, raw_token, expires_at)
    return response


@app.post("/api/auth/logout")
def logout(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        conn.execute("DELETE FROM api_authtoken WHERE id = ?", (auth["token_id"],))
    response = JSONResponse({"ok": True})
    _clear_session_cookie(request, response)
    return response


@app.post("/api/auth/logout-all")
def logout_all(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        cur = conn.execute("DELETE FROM api_authtoken WHERE user_id = ?", (auth["user_id"],))
        revoked = cur.rowcount
    response = JSONResponse({"ok": True, "revoked": revoked})
    _clear_session_cookie(request, response)
    return response


@app.get("/api/auth/me")
def me(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        return {"user": db.ensure_user_defaults(conn, auth["user_id"])}


@app.get("/api/auth/sessions")
def list_sessions(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT id, created_at, expires_at FROM api_authtoken WHERE user_id = ? ORDER BY created_at DESC",
            (auth["user_id"],),
        ).fetchall()
    return [
        {
            "id": int(r["id"]),
            "device_label": "Web Session",
            "created_at": r["created_at"],
            "expires_at": r["expires_at"],
            "is_current": int(r["id"]) == auth["token_id"],
        }
        for r in rows
    ]


@app.delete("/api/auth/sessions/{session_id}")
def revoke_session(session_id: int, request: Request, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT id FROM api_authtoken WHERE id = ? AND user_id = ?",
            (session_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Session not found.")
        conn.execute("DELETE FROM api_authtoken WHERE id = ?", (session_id,))
    response = JSONResponse({"ok": True, "revoked_current": session_id == auth["token_id"]})
    if session_id == auth["token_id"]:
        _clear_session_cookie(request, response)
    return response


@app.post("/api/auth/change-password")
async def change_password(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    current_pw = str(data.get("current_password", ""))
    new_pw = str(data.get("new_password", ""))
    if len(new_pw) < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters.")
    with db.get_conn() as conn:
        user = conn.execute("SELECT password FROM auth_user WHERE id = ?", (auth["user_id"],)).fetchone()
        if not user or not verify_password(current_pw, user["password"]):
            raise HTTPException(status_code=400, detail="Current password is incorrect.")
        conn.execute("UPDATE auth_user SET password = ? WHERE id = ?", (hash_password(new_pw), auth["user_id"]))
        conn.execute(
            "DELETE FROM api_authtoken WHERE user_id = ? AND id != ?",
            (auth["user_id"], auth["token_id"]),
        )
    return {"ok": True}


# ---------- Profile, Personalization & Settings ----------

@app.get("/api/profile")
def get_profile(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        return db.ensure_user_defaults(conn, auth["user_id"])


@app.patch("/api/profile")
async def update_profile(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    with db.get_conn() as conn:
        current = db.ensure_user_defaults(conn, auth["user_id"])
        name = str(data.get("name", current["name"])).strip() or current["name"]
        initials = (str(data.get("initials", "")).strip().upper()[:3]) or make_initials(name)
        avatar_color = str(data.get("avatar_color", current["avatar_color"])).strip() or current["avatar_color"]
        conn.execute(
            "UPDATE api_userprofile SET display_name = ?, initials = ?, avatar_color = ? WHERE user_id = ?",
            (name, initials, avatar_color, auth["user_id"]),
        )
        conn.execute("UPDATE auth_user SET first_name = ? WHERE id = ?", (name, auth["user_id"]))
        row = conn.execute("SELECT * FROM api_userprofile WHERE user_id = ?", (auth["user_id"],)).fetchone()
        return db.serialize_profile(row, auth["email"])


@app.get("/api/personalization")
def get_personalization(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        db.ensure_user_defaults(conn, auth["user_id"])
        row = conn.execute("SELECT * FROM api_personalization WHERE user_id = ?", (auth["user_id"],)).fetchone()
        return db.serialize_personalization(row)


@app.patch("/api/personalization")
async def update_personalization(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    with db.get_conn() as conn:
        db.ensure_user_defaults(conn, auth["user_id"])
        cur = conn.execute("SELECT * FROM api_personalization WHERE user_id = ?", (auth["user_id"],)).fetchone()
        custom_instructions = str(data.get("custom_instructions", cur["custom_instructions"]))
        memory_enabled = 1 if data.get("memory_enabled", bool(cur["memory_enabled"])) else 0
        tone = str(data.get("tone", cur["tone"])).strip() or cur["tone"]
        now = db.utc_now_iso()
        conn.execute(
            """
            UPDATE api_personalization
            SET custom_instructions = ?, memory_enabled = ?, tone = ?, updated_at = ?
            WHERE user_id = ?
            """,
            (custom_instructions, memory_enabled, tone, now, auth["user_id"]),
        )
        row = conn.execute("SELECT * FROM api_personalization WHERE user_id = ?", (auth["user_id"],)).fetchone()
        return db.serialize_personalization(row)


@app.get("/api/settings")
def get_settings(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        db.ensure_user_defaults(conn, auth["user_id"])
        row = conn.execute("SELECT * FROM api_usersettings WHERE user_id = ?", (auth["user_id"],)).fetchone()
        return db.serialize_settings(row)


@app.patch("/api/settings")
async def update_settings(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    with db.get_conn() as conn:
        db.ensure_user_defaults(conn, auth["user_id"])
        cur = conn.execute("SELECT * FROM api_usersettings WHERE user_id = ?", (auth["user_id"],)).fetchone()
        theme = str(data.get("theme", cur["theme"])).strip() or cur["theme"]
        language = str(data.get("language", cur["language"])).strip() or cur["language"]
        voice = str(data.get("voice", cur["voice"])).strip() or cur["voice"]
        now = db.utc_now_iso()
        conn.execute(
            "UPDATE api_usersettings SET theme = ?, language = ?, voice = ?, updated_at = ? WHERE user_id = ?",
            (theme, language, voice, now, auth["user_id"]),
        )
        row = conn.execute("SELECT * FROM api_usersettings WHERE user_id = ?", (auth["user_id"],)).fetchone()
        return db.serialize_settings(row)


# ---------- Projects ----------

@app.get("/api/projects")
def list_projects(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM api_project WHERE user_id = ? ORDER BY updated_at DESC, id DESC",
            (auth["user_id"],),
        ).fetchall()
    return [db.serialize_project(r) for r in rows]


@app.post("/api/projects", status_code=201)
async def create_project(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    name = str(data.get("name", "")).strip()
    if not name:
        raise HTTPException(status_code=400, detail="Project name is required.")
    now = db.utc_now_iso()
    with db.get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO api_project (user_id, name, description, instructions, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                auth["user_id"],
                name[:80],
                str(data.get("description", "")).strip()[:240],
                str(data.get("instructions", "")).strip(),
                now,
                now,
            ),
        )
        row = conn.execute("SELECT * FROM api_project WHERE id = ?", (cur.lastrowid,)).fetchone()
    return db.serialize_project(row)


@app.get("/api/projects/{project_id}")
def get_project(project_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_project WHERE id = ? AND user_id = ?",
            (project_id, auth["user_id"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="Project not found.")
    return db.serialize_project(row)


@app.patch("/api/projects/{project_id}")
async def update_project(project_id: int, request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_project WHERE id = ? AND user_id = ?",
            (project_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Project not found.")
        name = str(data.get("name", row["name"])).strip() or row["name"]
        desc = str(data.get("description", row["description"])).strip()
        instr = str(data.get("instructions", row["instructions"])).strip()
        now = db.utc_now_iso()
        conn.execute(
            "UPDATE api_project SET name = ?, description = ?, instructions = ?, updated_at = ? WHERE id = ?",
            (name[:80], desc[:240], instr, now, project_id),
        )
        updated = conn.execute("SELECT * FROM api_project WHERE id = ?", (project_id,)).fetchone()
    return db.serialize_project(updated)


@app.delete("/api/projects/{project_id}", status_code=204)
def delete_project(project_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM api_project WHERE id = ? AND user_id = ?",
            (project_id, auth["user_id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Project not found.")
    return Response(status_code=204)


# ---------- Chats & Messages ----------

@app.get("/api/chats")
def list_chats(
    q: str = Query(default=""),
    project_id: int | None = Query(default=None),
    auth: dict[str, Any] = Depends(require_auth),
):
    sql = "SELECT * FROM api_chat WHERE user_id = ?"
    params: list[Any] = [auth["user_id"]]
    if project_id is not None:
        sql += " AND project_id = ?"
        params.append(project_id)
    if q.strip():
        like = f"%{q.strip()}%"
        sql += " AND (title LIKE ? OR EXISTS (SELECT 1 FROM api_message m WHERE m.chat_id = api_chat.id AND m.content LIKE ?))"
        params.extend([like, like])
    sql += " ORDER BY pinned DESC, updated_at DESC, id DESC"
    with db.get_conn() as conn:
        rows = conn.execute(sql, tuple(params)).fetchall()
        return [db.serialize_chat(conn, r) for r in rows]


@app.post("/api/chats", status_code=201)
async def create_chat(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    title = (str(data.get("title", "New chat")).strip() or "New chat")[:120]
    mode = str(data.get("mode", "standard")).strip() or "standard"
    project_id = data.get("project_id")
    now = db.utc_now_iso()
    with db.get_conn() as conn:
        resolved_pid = None
        if project_id is not None:
            proj = conn.execute(
                "SELECT id FROM api_project WHERE id = ? AND user_id = ?",
                (project_id, auth["user_id"]),
            ).fetchone()
            resolved_pid = int(proj["id"]) if proj else None
        cur = conn.execute(
            """
            INSERT INTO api_chat (user_id, project_id, title, pinned, mode, created_at, updated_at)
            VALUES (?, ?, ?, 0, ?, ?, ?)
            """,
            (auth["user_id"], resolved_pid, title, mode, now, now),
        )
        row = conn.execute("SELECT * FROM api_chat WHERE id = ?", (cur.lastrowid,)).fetchone()
        return db.serialize_chat(conn, row)


@app.delete("/api/chats/clear")
def clear_chats(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        cur = conn.execute("DELETE FROM api_chat WHERE user_id = ?", (auth["user_id"],))
        deleted = cur.rowcount
    return {"ok": True, "deleted": deleted}


@app.get("/api/chats/export")
def export_chats(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM api_chat WHERE user_id = ? ORDER BY updated_at DESC",
            (auth["user_id"],),
        ).fetchall()
        payload = {
            "exported_at": db.utc_now_iso(),
            "user_email": auth["email"],
            "chats": [db.serialize_chat(conn, r) for r in rows],
        }
    return Response(
        content=json.dumps(payload, indent=2),
        media_type="application/json",
        headers={"Content-Disposition": 'attachment; filename="mygpt-chats.json"'},
    )


@app.get("/api/chats/{chat_id}")
def get_chat(chat_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_chat WHERE id = ? AND user_id = ?",
            (chat_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Chat not found.")
        return db.serialize_chat(conn, row)


@app.patch("/api/chats/{chat_id}")
async def update_chat(chat_id: int, request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_chat WHERE id = ? AND user_id = ?",
            (chat_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Chat not found.")
        title = (str(data.get("title", row["title"])).strip() or row["title"])[:120]
        pinned = 1 if data.get("pinned", bool(row["pinned"])) else 0
        mode = str(data.get("mode", row["mode"])).strip() or row["mode"]
        project_id = row["project_id"]
        if "project_id" in data:
            raw_pid = data["project_id"]
            if raw_pid is None:
                project_id = None
            else:
                proj = conn.execute(
                    "SELECT id FROM api_project WHERE id = ? AND user_id = ?",
                    (raw_pid, auth["user_id"]),
                ).fetchone()
                project_id = int(proj["id"]) if proj else None
        now = db.utc_now_iso()
        conn.execute(
            "UPDATE api_chat SET title = ?, pinned = ?, mode = ?, project_id = ?, updated_at = ? WHERE id = ?",
            (title, pinned, mode, project_id, now, chat_id),
        )
        updated = conn.execute("SELECT * FROM api_chat WHERE id = ?", (chat_id,)).fetchone()
        return db.serialize_chat(conn, updated)


@app.delete("/api/chats/{chat_id}", status_code=204)
def delete_chat(chat_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM api_chat WHERE id = ? AND user_id = ?",
            (chat_id, auth["user_id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Chat not found.")
    return Response(status_code=204)


@app.post("/api/chats/{chat_id}/toggle-pin")
def toggle_pin(chat_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_chat WHERE id = ? AND user_id = ?",
            (chat_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Chat not found.")
        new_pin = 0 if row["pinned"] else 1
        conn.execute(
            "UPDATE api_chat SET pinned = ?, updated_at = ? WHERE id = ?",
            (new_pin, db.utc_now_iso(), chat_id),
        )
        updated = conn.execute("SELECT * FROM api_chat WHERE id = ?", (chat_id,)).fetchone()
        return db.serialize_chat(conn, updated)


def _run_chat_turn(conn, user_id: int, chat_id: int, content: str, mode: str) -> tuple[dict, dict, dict]:
    chat_row = conn.execute(
        "SELECT * FROM api_chat WHERE id = ? AND user_id = ?",
        (chat_id, user_id),
    ).fetchone()
    if not chat_row:
        raise HTTPException(status_code=404, detail="Chat not found.")

    history_rows = conn.execute(
        "SELECT role, content FROM api_message WHERE chat_id = ? ORDER BY created_at ASC, id ASC",
        (chat_id,),
    ).fetchall()
    history = [{"role": r["role"], "content": r["content"]} for r in history_rows]

    pers = conn.execute("SELECT custom_instructions FROM api_personalization WHERE user_id = ?", (user_id,)).fetchone()
    custom_instr = pers["custom_instructions"] if pers else ""
    project_instr = ""
    if chat_row["project_id"] is not None:
        proj = conn.execute("SELECT instructions FROM api_project WHERE id = ?", (chat_row["project_id"],)).fetchone()
        project_instr = proj["instructions"] if proj else ""

    now = db.utc_now_iso()
    user_cur = conn.execute(
        """
        INSERT INTO api_message (chat_id, role, content, mode, provider, model, sources, image_url, created_at)
        VALUES (?, 'user', ?, ?, '', '', '[]', '', ?)
        """,
        (chat_id, content, mode, now),
    )
    user_msg_row = conn.execute("SELECT * FROM api_message WHERE id = ?", (user_cur.lastrowid,)).fetchone()

    try:
        reply = generate_reply(
            prompt=content,
            mode=mode,
            history=history,
            custom_instructions=custom_instr,
            project_instructions=project_instr,
        )
        assistant_content = reply["content"]
        provider = reply["provider"]
        model = reply["model"]
        sources = reply.get("sources", [])
    except Exception as exc:
        assistant_content = f"I couldn't reach a live LLM provider right now ({exc}). Please check your server-side API keys."
        provider = "offline"
        model = "fallback"
        sources = []

    asst_now = db.utc_now_iso()
    asst_cur = conn.execute(
        """
        INSERT INTO api_message (chat_id, role, content, mode, provider, model, sources, image_url, created_at)
        VALUES (?, 'assistant', ?, ?, ?, ?, ?, '', ?)
        """,
        (chat_id, assistant_content, mode, provider, model, json.dumps(sources), asst_now),
    )
    asst_msg_row = conn.execute("SELECT * FROM api_message WHERE id = ?", (asst_cur.lastrowid,)).fetchone()

    new_title = chat_row["title"]
    if len(history) == 0 and (not new_title or new_title == "New chat"):
        new_title = content[:60]

    conn.execute(
        "UPDATE api_chat SET title = ?, mode = ?, updated_at = ? WHERE id = ?",
        (new_title, mode, asst_now, chat_id),
    )
    updated_chat = conn.execute("SELECT * FROM api_chat WHERE id = ?", (chat_id,)).fetchone()
    return (
        db.serialize_chat(conn, updated_chat),
        db.serialize_message(user_msg_row),
        db.serialize_message(asst_msg_row),
    )


@app.post("/api/chats/{chat_id}/messages", status_code=201)
async def send_chat_message(chat_id: int, request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    content = str(data.get("content", "")).strip()
    mode = str(data.get("mode", "standard")).strip() or "standard"
    if not content:
        raise HTTPException(status_code=400, detail="Message content is required.")
    with db.get_conn() as conn:
        chat_data, user_msg, asst_msg = _run_chat_turn(conn, auth["user_id"], chat_id, content, mode)
    return {"chat": chat_data, "user_message": user_msg, "assistant_message": asst_msg}


@app.post("/api/chats/{chat_id}/messages/stream")
async def stream_chat_message(chat_id: int, request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    content = str(data.get("content", "")).strip()
    mode = str(data.get("mode", "standard")).strip() or "standard"
    if not content:
        raise HTTPException(status_code=400, detail="Message content is required.")

    def _gen():
        with db.get_conn() as conn:
            chat_data, user_msg, asst_msg = _run_chat_turn(conn, auth["user_id"], chat_id, content, mode)
        yield _sse_event("start", {"chat_id": chat_id, "user_message": user_msg})
        text = asst_msg["content"]
        step = 32
        for i in range(0, len(text), step):
            yield _sse_event("delta", {"text": text[i : i + step]})
        yield _sse_event("done", {"chat": chat_data, "user_message": user_msg, "assistant_message": asst_msg})

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/chat", status_code=201)
async def quick_chat(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    message = str(data.get("message", "")).strip()
    mode = str(data.get("mode", "standard")).strip() or "standard"
    project_id = data.get("project_id")
    if not message:
        raise HTTPException(status_code=400, detail="Message is required.")

    now = db.utc_now_iso()
    with db.get_conn() as conn:
        resolved_pid = None
        if project_id is not None:
            proj = conn.execute(
                "SELECT id FROM api_project WHERE id = ? AND user_id = ?",
                (project_id, auth["user_id"]),
            ).fetchone()
            resolved_pid = int(proj["id"]) if proj else None
        cur = conn.execute(
            """
            INSERT INTO api_chat (user_id, project_id, title, pinned, mode, created_at, updated_at)
            VALUES (?, ?, ?, 0, ?, ?, ?)
            """,
            (auth["user_id"], resolved_pid, message[:60], mode, now, now),
        )
        chat_id = int(cur.lastrowid)
        chat_data, _, _ = _run_chat_turn(conn, auth["user_id"], chat_id, message, mode)
    return chat_data


@app.post("/api/chat/stream")
async def quick_chat_stream(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    message = str(data.get("message", "")).strip()
    mode = str(data.get("mode", "standard")).strip() or "standard"
    project_id = data.get("project_id")
    if not message:
        raise HTTPException(status_code=400, detail="Message is required.")

    def _gen():
        now = db.utc_now_iso()
        with db.get_conn() as conn:
            resolved_pid = None
            if project_id is not None:
                proj = conn.execute(
                    "SELECT id FROM api_project WHERE id = ? AND user_id = ?",
                    (project_id, auth["user_id"]),
                ).fetchone()
                resolved_pid = int(proj["id"]) if proj else None
            cur = conn.execute(
                """
                INSERT INTO api_chat (user_id, project_id, title, pinned, mode, created_at, updated_at)
                VALUES (?, ?, ?, 0, ?, ?, ?)
                """,
                (auth["user_id"], resolved_pid, message[:60], mode, now, now),
            )
            chat_id = int(cur.lastrowid)
            chat_data, user_msg, asst_msg = _run_chat_turn(conn, auth["user_id"], chat_id, message, mode)
        yield _sse_event("start", {"chat_id": chat_id, "user_message": user_msg})
        text = asst_msg["content"]
        step = 32
        for i in range(0, len(text), step):
            yield _sse_event("delta", {"text": text[i : i + step]})
        yield _sse_event("done", {"chat": chat_data, "user_message": user_msg, "assistant_message": asst_msg})

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/chat/guest/stream")
async def guest_chat_stream(request: Request):
    data = await _read_json(request)
    message = str(data.get("message", "")).strip()
    mode = str(data.get("mode", "standard")).strip() or "standard"
    raw_history = data.get("history") or []
    history = [
        {"role": str(h.get("role", "user")), "content": str(h.get("content", ""))[:4000]}
        for h in raw_history[-10:]
        if isinstance(h, dict) and h.get("role") in {"user", "assistant"}
    ]
    if not message:
        raise HTTPException(status_code=400, detail="Message is required.")

    now = db.utc_now_iso()
    chat_id = f"guest_{secrets.token_hex(4)}"
    user_msg = {"id": f"msg_{secrets.token_hex(4)}", "role": "user", "content": message, "mode": mode, "created_at": now}

    def _gen():
        yield _sse_event("start", {"chat_id": chat_id, "user_message": user_msg})
        try:
            reply = generate_reply(prompt=message, mode=mode, history=history)
            text = reply["content"]
            step = 32
            for i in range(0, len(text), step):
                yield _sse_event("delta", {"text": text[i : i + step]})
            asst_msg = {
                "id": f"msg_{secrets.token_hex(4)}",
                "role": "assistant",
                "content": text,
                "mode": mode,
                "provider": reply["provider"],
                "model": reply["model"],
                "sources": reply.get("sources", []),
                "created_at": db.utc_now_iso(),
            }
            guest_chat = {
                "id": chat_id,
                "project_id": None,
                "title": message[:56],
                "pinned": False,
                "mode": mode,
                "messages": [*history, user_msg, asst_msg],
                "created_at": now,
                "updated_at": asst_msg["created_at"],
            }
            yield _sse_event("done", {"chat": guest_chat, "user_message": user_msg, "assistant_message": asst_msg})
        except Exception as exc:
            yield _sse_event("error", {"error": str(exc)})

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ---------- Images & Media Gallery ----------

@app.get("/api/images")
def list_images(auth: dict[str, Any] = Depends(require_auth)):
    items: list[dict[str, Any]] = []
    with db.get_conn() as conn:
        files = conn.execute(
            "SELECT id, name, file, notes FROM api_libraryfile WHERE user_id = ? AND category IN ('image', 'video') ORDER BY created_at DESC",
            (auth["user_id"],),
        ).fetchall()
        for f in files:
            items.append(
                {
                    "id": f"file-{f['id']}",
                    "kind": "media",
                    "url": f"/media/{f['file'].lstrip('/')}" if f["file"] else "",
                    "title": f["name"],
                    "caption": f["notes"],
                }
            )
        msgs = conn.execute(
            """
            SELECT m.id, m.image_url, m.content
            FROM api_message m
            JOIN api_chat c ON c.id = m.chat_id
            WHERE c.user_id = ? AND m.image_url != ''
            ORDER BY m.created_at DESC
            """,
            (auth["user_id"],),
        ).fetchall()
        for m in msgs:
            items.append(
                {
                    "id": f"msg-{m['id']}",
                    "kind": "generated",
                    "url": m["image_url"],
                    "title": "Generated visual",
                    "caption": m["content"][:120],
                }
            )
    return items


# ---------- Plugins ----------

@app.get("/api/plugins")
def list_plugins(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        db.ensure_catalog(conn)
        installed_ids = {
            r["plugin_id"]
            for r in conn.execute("SELECT plugin_id FROM api_userplugin WHERE user_id = ?", (auth["user_id"],)).fetchall()
        }
        rows = conn.execute("SELECT * FROM api_plugin").fetchall()
    return [db.serialize_plugin(r, installed_ids) for r in rows]


@app.post("/api/plugins/{plugin_id}/toggle")
def toggle_plugin(plugin_id: str, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        db.ensure_catalog(conn)
        plugin = conn.execute("SELECT * FROM api_plugin WHERE id = ?", (plugin_id,)).fetchone()
        if not plugin:
            raise HTTPException(status_code=404, detail="Plugin not found.")
        existing = conn.execute(
            "SELECT id FROM api_userplugin WHERE user_id = ? AND plugin_id = ?",
            (auth["user_id"], plugin_id),
        ).fetchone()
        if existing:
            conn.execute("DELETE FROM api_userplugin WHERE id = ?", (existing["id"],))
            installed_ids: set[str] = set()
        else:
            conn.execute(
                "INSERT INTO api_userplugin (user_id, plugin_id, installed_at) VALUES (?, ?, ?)",
                (auth["user_id"], plugin_id, db.utc_now_iso()),
            )
            installed_ids = {plugin_id}
    return db.serialize_plugin(plugin, installed_ids)


# ---------- Library & Editable Docs ----------

@app.get("/api/library")
def list_library(q: str = Query(default=""), auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        if q.strip():
            like = f"%{q.strip()}%"
            rows = conn.execute(
                "SELECT * FROM api_libraryfile WHERE user_id = ? AND (name LIKE ? OR notes LIKE ?) ORDER BY created_at DESC",
                (auth["user_id"], like, like),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM api_libraryfile WHERE user_id = ? ORDER BY created_at DESC",
                (auth["user_id"],),
            ).fetchall()
    return [db.serialize_library_file(r) for r in rows]


@app.post("/api/library", status_code=201)
async def upload_library_file(file: UploadFile = File(...), auth: dict[str, Any] = Depends(require_auth)):
    safe_name = sanitize_filename(file.filename or "upload.txt")
    ext = Path(safe_name).suffix.lower()
    if ext not in ALLOWED_UPLOAD_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type: {ext or 'unknown'}")

    content = await file.read()
    if len(content) > 50 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds 50 MB limit.")

    storage_name = f"lib_{int(datetime.now(timezone.utc).timestamp())}_{secrets.token_hex(6)}{ext}"
    dest = safe_media_path(storage_name)
    if dest is None:
        raise HTTPException(status_code=400, detail="Invalid file path.")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content)

    mime = file.content_type or "application/octet-stream"
    category = _classify_category(safe_name, mime)
    with db.get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO api_libraryfile (user_id, name, category, mime_type, size_bytes, file, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?, '', ?)
            """,
            (auth["user_id"], safe_name[:160], category, mime[:80], len(content), storage_name, db.utc_now_iso()),
        )
        row = conn.execute("SELECT * FROM api_libraryfile WHERE id = ?", (cur.lastrowid,)).fetchone()
    return db.serialize_library_file(row)


@app.post("/api/library/docs", status_code=201)
async def create_library_doc(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    raw_name = sanitize_filename(str(data.get("name", "untitled.md")), "untitled.md")
    if not Path(raw_name).suffix:
        raw_name = f"{raw_name}.md"
    ext = Path(raw_name).suffix.lower()
    if ext not in db.EDITABLE_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Unsupported document extension.")

    content_bytes = str(data.get("content", "")).encode("utf-8")
    notes = str(data.get("notes", "")).strip()
    storage_name = f"doc_{int(datetime.now(timezone.utc).timestamp())}_{secrets.token_hex(6)}{ext}"
    dest = safe_media_path(storage_name)
    if dest is None:
        raise HTTPException(status_code=400, detail="Invalid path.")
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_bytes(content_bytes)

    mime = "text/markdown" if ext == ".md" else "application/json" if ext == ".json" else "text/plain"
    category = _classify_category(raw_name, mime)
    with db.get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO api_libraryfile (user_id, name, category, mime_type, size_bytes, file, notes, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (auth["user_id"], raw_name[:160], category, mime, len(content_bytes), storage_name, notes, db.utc_now_iso()),
        )
        row = conn.execute("SELECT * FROM api_libraryfile WHERE id = ?", (cur.lastrowid,)).fetchone()
    return db.serialize_library_file(row)


@app.get("/api/library/{file_id}/content")
def get_library_content(file_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_libraryfile WHERE id = ? AND user_id = ?",
            (file_id, auth["user_id"]),
        ).fetchone()
    if not row:
        raise HTTPException(status_code=404, detail="File not found.")
    if not db.is_editable_file(row["name"], row["mime_type"]):
        raise HTTPException(status_code=400, detail="File type is not editable text.")
    target = safe_media_path(row["file"] or "")
    content = target.read_text(encoding="utf-8", errors="replace") if (target and target.is_file()) else ""
    return {"file": db.serialize_library_file(row), "content": content}


@app.patch("/api/library/{file_id}")
async def update_library_file(file_id: int, request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_libraryfile WHERE id = ? AND user_id = ?",
            (file_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="File not found.")
        name = sanitize_filename(str(data.get("name", row["name"])), row["name"])[:160]
        notes = str(data.get("notes", row["notes"]))
        size_bytes = int(row["size_bytes"])
        if "content" in data and db.is_editable_file(name, row["mime_type"]):
            target = safe_media_path(row["file"] or "")
            if target is not None:
                encoded = str(data["content"]).encode("utf-8")
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(encoded)
                size_bytes = len(encoded)
        conn.execute(
            "UPDATE api_libraryfile SET name = ?, notes = ?, size_bytes = ? WHERE id = ?",
            (name, notes, size_bytes, file_id),
        )
        updated = conn.execute("SELECT * FROM api_libraryfile WHERE id = ?", (file_id,)).fetchone()
    return db.serialize_library_file(updated)


@app.delete("/api/library/{file_id}", status_code=204)
def delete_library_file(file_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT file FROM api_libraryfile WHERE id = ? AND user_id = ?",
            (file_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="File not found.")
        conn.execute("DELETE FROM api_libraryfile WHERE id = ?", (file_id,))
    target = safe_media_path(row["file"] or "")
    if target is not None and target.is_file():
        target.unlink(missing_ok=True)
    return Response(status_code=204)


# ---------- Plans & Payments ----------

@app.get("/api/plans")
def list_plans():
    with db.get_conn() as conn:
        db.ensure_catalog(conn)
        rows = conn.execute("SELECT * FROM api_plan ORDER BY price_inr ASC").fetchall()
    return [db.serialize_plan(r) for r in rows]


@app.get("/api/payments/config")
def payments_config():
    _, test_mode = config.get_payment_secret()
    return {
        "key_id": config.RAZORPAY_KEY_ID,
        "test_mode": test_mode,
        "currency": "INR",
    }


@app.post("/api/payments/create-order", status_code=201)
async def create_payment_order(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    plan_id = str(data.get("plan_id", "pro")).strip().lower()
    billing_cycle = str(data.get("billing_cycle", "monthly")).strip().lower()
    with db.get_conn() as conn:
        db.ensure_catalog(conn)
        plan = conn.execute("SELECT * FROM api_plan WHERE id = ?", (plan_id,)).fetchone()
        if not plan or int(plan["price_inr"]) <= 0:
            raise HTTPException(status_code=400, detail="Select a paid plan (pro or ultra).")
        unit_price = int(plan["price_inr"])
        amount_inr = round(unit_price * 12 * 0.8) if billing_cycle == "annual" else unit_price
        amount_paise = amount_inr * 100
        order_id = f"order_{secrets.token_hex(8)}"
        receipt_no = f"RCPT-{secrets.token_hex(3).upper()}"
        cur = conn.execute(
            """
            INSERT INTO api_paymentorder (
                user_id, plan_id, amount_paise, currency, status,
                razorpay_order_id, razorpay_payment_id, receipt_no, created_at, paid_at
            ) VALUES (?, ?, ?, 'INR', 'created', ?, '', ?, ?, NULL)
            """,
            (auth["user_id"], plan_id, amount_paise, order_id, receipt_no, db.utc_now_iso()),
        )
        row = conn.execute("SELECT * FROM api_paymentorder WHERE id = ?", (cur.lastrowid,)).fetchone()
    _, test_mode = config.get_payment_secret()
    payload: dict[str, Any] = {
        "order": db.serialize_payment(row),
        "key_id": config.RAZORPAY_KEY_ID,
        "test_mode": test_mode,
    }
    if test_mode:
        sim_pid = f"pay_test_{secrets.token_hex(6)}"
        payload["simulated_payment_id"] = sim_pid
        payload["simulated_signature"] = sign_order_payment(order_id, sim_pid)
    return payload


@app.post("/api/payments/verify")
async def verify_payment(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    order_id = str(data.get("razorpay_order_id", "")).strip()
    payment_id = str(data.get("razorpay_payment_id", "")).strip()
    signature = str(data.get("razorpay_signature", "")).strip()
    if not order_id or not payment_id or not signature:
        raise HTTPException(status_code=400, detail="Missing payment verification fields.")
    if not verify_order_signature(order_id, payment_id, signature):
        raise HTTPException(status_code=400, detail="Invalid Razorpay payment signature.")

    with db.get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM api_paymentorder WHERE razorpay_order_id = ? AND user_id = ?",
            (order_id, auth["user_id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Order not found.")
        now = db.utc_now_iso()
        conn.execute(
            "UPDATE api_paymentorder SET status = 'paid', razorpay_payment_id = ?, paid_at = ? WHERE id = ?",
            (payment_id, now, row["id"]),
        )
        conn.execute(
            "UPDATE api_userprofile SET plan_id = ? WHERE user_id = ?",
            (row["plan_id"], auth["user_id"]),
        )
        updated = conn.execute("SELECT * FROM api_paymentorder WHERE id = ?", (row["id"],)).fetchone()
        profile = db.ensure_user_defaults(conn, auth["user_id"])
    return {"receipt": db.serialize_payment(updated), "user": profile}


@app.post("/api/payments/select-plan")
async def select_free_plan(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    plan_id = str(data.get("plan_id", "normal")).strip().lower()
    if plan_id != "normal":
        raise HTTPException(status_code=400, detail="Paid plans must go through checkout verification.")
    with db.get_conn() as conn:
        db.ensure_catalog(conn)
        conn.execute("UPDATE api_userprofile SET plan_id = 'normal' WHERE user_id = ?", (auth["user_id"],))
        profile = db.ensure_user_defaults(conn, auth["user_id"])
    return {"ok": True, "user": profile}


@app.get("/api/payments/history")
def payment_history(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM api_paymentorder WHERE user_id = ? AND status = 'paid' ORDER BY paid_at DESC, id DESC",
            (auth["user_id"],),
        ).fetchall()
    return [db.serialize_payment(r) for r in rows]


# ---------- Feedback ----------

@app.get("/api/feedback")
def list_feedback(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM api_feedback WHERE user_id = ? ORDER BY created_at DESC, id DESC",
            (auth["user_id"],),
        ).fetchall()
    return [db.serialize_feedback(r) for r in rows]


@app.post("/api/feedback", status_code=201)
async def submit_feedback(request: Request, auth: dict[str, Any] = Depends(require_auth)):
    data = await _read_json(request)
    raw_msg = str(data.get("message", "")).strip()
    subject = str(data.get("subject", "")).strip()
    if not raw_msg:
        raise HTTPException(status_code=400, detail="Feedback message is required.")
    message = f"[{subject}] {raw_msg}" if subject else raw_msg
    category = str(data.get("category", "general")).strip().lower() or "general"
    rating = max(1, min(5, int(data.get("rating", 5) or 5)))
    name = str(data.get("name", "")).strip()[:80]
    email = str(data.get("email", auth["email"])).strip()[:254]
    with db.get_conn() as conn:
        cur = conn.execute(
            """
            INSERT INTO api_feedback (user_id, name, email, category, rating, message, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (auth["user_id"], name, email, category[:24], rating, message, db.utc_now_iso()),
        )
        row = conn.execute("SELECT * FROM api_feedback WHERE id = ?", (cur.lastrowid,)).fetchone()
    return db.serialize_feedback(row)


@app.delete("/api/feedback/clear")
def clear_feedback(auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        cur = conn.execute("DELETE FROM api_feedback WHERE user_id = ?", (auth["user_id"],))
        deleted = cur.rowcount
    return {"ok": True, "deleted": deleted}


@app.delete("/api/feedback/{feedback_id}", status_code=204)
def delete_feedback(feedback_id: int, auth: dict[str, Any] = Depends(require_auth)):
    with db.get_conn() as conn:
        cur = conn.execute(
            "DELETE FROM api_feedback WHERE id = ? AND user_id = ?",
            (feedback_id, auth["user_id"]),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Feedback not found.")
    return Response(status_code=204)
