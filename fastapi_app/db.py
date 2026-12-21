import json
import secrets
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Iterator

from api.constants import DEFAULT_PLANS, DEFAULT_PLUGINS

from .config import DB_PATH, TOKEN_TTL_DAYS
from .security import hash_password, hash_token, issue_token_str, make_initials

AVATAR_COLORS = ["#0f172a", "#1e3a8a", "#0f766e", "#334155", "#3730a3", "#155e75"]


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def parse_iso(value: str | None) -> datetime | None:
    if not value:
        return None
    raw = str(value).strip()
    if raw.endswith("Z"):
        raw = raw[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def _loads_json(value: Any, fallback: Any) -> Any:
    if value is None:
        return fallback
    if isinstance(value, (list, dict)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return fallback


def _connect(db_path: Path | None = None) -> sqlite3.Connection:
    target = Path(db_path or DB_PATH)
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), timeout=20.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA busy_timeout = 20000;")
    return conn


@contextmanager
def get_conn(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    conn = _connect(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def ensure_schema(db_path: Path | None = None) -> None:
    """Create Django-compatible SQLite3 tables if they do not exist yet."""
    ddl = """
    CREATE TABLE IF NOT EXISTS auth_user (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        password VARCHAR(128) NOT NULL,
        last_login DATETIME NULL,
        is_superuser BOOLEAN NOT NULL DEFAULT 0,
        username VARCHAR(150) NOT NULL UNIQUE,
        first_name VARCHAR(150) NOT NULL DEFAULT '',
        last_name VARCHAR(150) NOT NULL DEFAULT '',
        email VARCHAR(254) NOT NULL DEFAULT '',
        is_staff BOOLEAN NOT NULL DEFAULT 0,
        is_active BOOLEAN NOT NULL DEFAULT 1,
        date_joined DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_plan (
        id VARCHAR(32) PRIMARY KEY,
        name VARCHAR(64) NOT NULL,
        audience VARCHAR(120) NOT NULL DEFAULT '',
        price_inr INTEGER NOT NULL DEFAULT 0,
        billing_cycle VARCHAR(64) NOT NULL DEFAULT 'per month',
        message_limit VARCHAR(64) NOT NULL DEFAULT '',
        model_access VARCHAR(120) NOT NULL DEFAULT '',
        storage_limit VARCHAR(64) NOT NULL DEFAULT '',
        features TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS api_userprofile (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE REFERENCES auth_user(id) ON DELETE CASCADE,
        display_name VARCHAR(80) NOT NULL,
        initials VARCHAR(3) NOT NULL DEFAULT 'MG',
        avatar_color VARCHAR(16) NOT NULL DEFAULT '#0f172a',
        auth_provider VARCHAR(24) NOT NULL DEFAULT 'email',
        plan_id VARCHAR(32) NULL REFERENCES api_plan(id) ON DELETE RESTRICT,
        created_at DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_authtoken (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        token_hash VARCHAR(64) NOT NULL UNIQUE,
        user_id INTEGER NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
        created_at DATETIME NOT NULL,
        expires_at DATETIME NOT NULL
    );

    CREATE INDEX IF NOT EXISTS api_authtoken_hash_idx ON api_authtoken(token_hash);

    CREATE TABLE IF NOT EXISTS api_personalization (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE REFERENCES auth_user(id) ON DELETE CASCADE,
        custom_instructions TEXT NOT NULL DEFAULT '',
        memory_enabled BOOLEAN NOT NULL DEFAULT 1,
        tone VARCHAR(24) NOT NULL DEFAULT 'balanced',
        updated_at DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_usersettings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL UNIQUE REFERENCES auth_user(id) ON DELETE CASCADE,
        theme VARCHAR(16) NOT NULL DEFAULT 'light',
        language VARCHAR(40) NOT NULL DEFAULT 'English (US)',
        voice VARCHAR(40) NOT NULL DEFAULT 'Neutral Studio',
        updated_at DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_project (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
        name VARCHAR(80) NOT NULL,
        description VARCHAR(240) NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_chat (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
        project_id INTEGER NULL REFERENCES api_project(id) ON DELETE SET NULL,
        title VARCHAR(120) NOT NULL DEFAULT 'New chat',
        pinned BOOLEAN NOT NULL DEFAULT 0,
        mode VARCHAR(24) NOT NULL DEFAULT 'standard',
        created_at DATETIME NOT NULL,
        updated_at DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_message (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        chat_id INTEGER NOT NULL REFERENCES api_chat(id) ON DELETE CASCADE,
        role VARCHAR(16) NOT NULL,
        content TEXT NOT NULL,
        mode VARCHAR(24) NOT NULL DEFAULT 'standard',
        provider VARCHAR(40) NOT NULL DEFAULT '',
        model VARCHAR(80) NOT NULL DEFAULT '',
        sources TEXT NOT NULL DEFAULT '[]',
        image_url VARCHAR(300) NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_libraryfile (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
        name VARCHAR(160) NOT NULL,
        category VARCHAR(24) NOT NULL DEFAULT 'document',
        mime_type VARCHAR(80) NOT NULL DEFAULT 'application/octet-stream',
        size_bytes INTEGER NOT NULL DEFAULT 0,
        file VARCHAR(255) NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at DATETIME NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_plugin (
        id VARCHAR(48) PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        description TEXT NOT NULL,
        category VARCHAR(32) NOT NULL,
        provider VARCHAR(64) NOT NULL,
        version VARCHAR(16) NOT NULL DEFAULT '1.0',
        capabilities TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS api_userplugin (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
        plugin_id VARCHAR(48) NOT NULL REFERENCES api_plugin(id) ON DELETE CASCADE,
        installed_at DATETIME NOT NULL,
        UNIQUE(user_id, plugin_id)
    );

    CREATE TABLE IF NOT EXISTS api_paymentorder (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
        plan_id VARCHAR(32) NOT NULL REFERENCES api_plan(id) ON DELETE RESTRICT,
        amount_paise INTEGER NOT NULL,
        currency VARCHAR(8) NOT NULL DEFAULT 'INR',
        status VARCHAR(16) NOT NULL DEFAULT 'created',
        razorpay_order_id VARCHAR(80) NOT NULL UNIQUE,
        razorpay_payment_id VARCHAR(80) NOT NULL DEFAULT '',
        receipt_no VARCHAR(32) NOT NULL,
        created_at DATETIME NOT NULL,
        paid_at DATETIME NULL
    );

    CREATE TABLE IF NOT EXISTS api_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NULL REFERENCES auth_user(id) ON DELETE SET NULL,
        name VARCHAR(80) NOT NULL DEFAULT '',
        email VARCHAR(254) NOT NULL DEFAULT '',
        category VARCHAR(24) NOT NULL DEFAULT 'general',
        rating INTEGER NOT NULL DEFAULT 5,
        message TEXT NOT NULL,
        created_at DATETIME NOT NULL
    );
    """
    with get_conn(db_path) as conn:
        conn.executescript(ddl)


def ensure_catalog(conn: sqlite3.Connection | None = None, db_path: Path | None = None) -> None:
    def _seed(c: sqlite3.Connection) -> None:
        for plan in DEFAULT_PLANS:
            c.execute(
                """
                INSERT INTO api_plan (
                    id, name, audience, price_inr, billing_cycle,
                    message_limit, model_access, storage_limit, features
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    audience = excluded.audience,
                    price_inr = excluded.price_inr,
                    billing_cycle = excluded.billing_cycle,
                    message_limit = excluded.message_limit,
                    model_access = excluded.model_access,
                    storage_limit = excluded.storage_limit,
                    features = excluded.features
                """,
                (
                    plan["id"],
                    plan["name"],
                    plan["audience"],
                    int(plan["price_inr"]),
                    plan["billing_cycle"],
                    plan["message_limit"],
                    plan["model_access"],
                    plan["storage_limit"],
                    json.dumps(plan["features"]),
                ),
            )
        for plugin in DEFAULT_PLUGINS:
            c.execute(
                """
                INSERT INTO api_plugin (
                    id, name, description, category, provider, version, capabilities
                ) VALUES (?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                    name = excluded.name,
                    description = excluded.description,
                    category = excluded.category,
                    provider = excluded.provider,
                    version = excluded.version,
                    capabilities = excluded.capabilities
                """,
                (
                    plugin["id"],
                    plugin["name"],
                    plugin["description"],
                    plugin["category"],
                    plugin["provider"],
                    plugin["version"],
                    json.dumps(plugin["capabilities"]),
                ),
            )

    if conn is not None:
        _seed(conn)
    else:
        with get_conn(db_path) as c:
            _seed(c)


def ensure_user_defaults(
    conn: sqlite3.Connection,
    user_id: int,
    display_name: str | None = None,
    auth_provider: str = "email",
) -> dict[str, Any]:
    ensure_catalog(conn)
    user = conn.execute(
        "SELECT id, username, email, first_name FROM auth_user WHERE id = ?",
        (user_id,),
    ).fetchone()
    if not user:
        raise ValueError("User not found")

    now = utc_now_iso()
    fallback_name = display_name or user["first_name"] or user["username"].split("@")[0]

    profile = conn.execute(
        "SELECT * FROM api_userprofile WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    if not profile:
        conn.execute(
            """
            INSERT INTO api_userprofile (
                user_id, display_name, initials, avatar_color, auth_provider, plan_id, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                fallback_name,
                make_initials(fallback_name),
                secrets.choice(AVATAR_COLORS),
                auth_provider,
                "normal",
                now,
            ),
        )
        profile = conn.execute(
            "SELECT * FROM api_userprofile WHERE user_id = ?",
            (user_id,),
        ).fetchone()
    elif not profile["plan_id"]:
        conn.execute(
            "UPDATE api_userprofile SET plan_id = ? WHERE user_id = ?",
            ("normal", user_id),
        )
        profile = conn.execute(
            "SELECT * FROM api_userprofile WHERE user_id = ?",
            (user_id,),
        ).fetchone()

    pers = conn.execute(
        "SELECT id FROM api_personalization WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    if not pers:
        conn.execute(
            """
            INSERT INTO api_personalization (user_id, custom_instructions, memory_enabled, tone, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, "", 1, "balanced", now),
        )

    settings_row = conn.execute(
        "SELECT id FROM api_usersettings WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    if not settings_row:
        conn.execute(
            """
            INSERT INTO api_usersettings (user_id, theme, language, voice, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            (user_id, "light", "English (US)", "Neutral Studio", now),
        )

    return serialize_profile(profile, user["email"] or user["username"])


def create_user(
    conn: sqlite3.Connection,
    name: str,
    email: str,
    password: str,
    auth_provider: str = "email",
) -> tuple[int, dict[str, Any]]:
    now = utc_now_iso()
    hashed = hash_password(password)
    cur = conn.execute(
        """
        INSERT INTO auth_user (
            password, is_superuser, username, first_name, last_name,
            email, is_staff, is_active, date_joined
        ) VALUES (?, 0, ?, ?, '', ?, 0, 1, ?)
        """,
        (hashed, email, name, email, now),
    )
    user_id = int(cur.lastrowid)
    profile = ensure_user_defaults(conn, user_id, display_name=name, auth_provider=auth_provider)
    return user_id, profile


def issue_auth_token(conn: sqlite3.Connection, user_id: int) -> tuple[str, int, str]:
    raw_token = issue_token_str()
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=TOKEN_TTL_DAYS)
    cur = conn.execute(
        """
        INSERT INTO api_authtoken (token_hash, user_id, created_at, expires_at)
        VALUES (?, ?, ?, ?)
        """,
        (hash_token(raw_token), user_id, now.isoformat(), expires.isoformat()),
    )
    return raw_token, int(cur.lastrowid), expires.isoformat()


def serialize_plan(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "audience": row["audience"],
        "price_inr": int(row["price_inr"]),
        "billing_cycle": row["billing_cycle"],
        "message_limit": row["message_limit"],
        "model_access": row["model_access"],
        "storage_limit": row["storage_limit"],
        "features": _loads_json(row["features"], []),
    }


def serialize_profile(row: sqlite3.Row, email: str) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "email": email,
        "name": row["display_name"],
        "initials": row["initials"],
        "avatar_color": row["avatar_color"],
        "plan_id": row["plan_id"] or "normal",
        "auth_provider": row["auth_provider"],
        "created_at": row["created_at"],
    }


def serialize_personalization(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "custom_instructions": row["custom_instructions"],
        "memory_enabled": bool(row["memory_enabled"]),
        "tone": row["tone"],
        "updated_at": row["updated_at"],
    }


def serialize_settings(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "theme": row["theme"],
        "language": row["language"],
        "voice": row["voice"],
        "updated_at": row["updated_at"],
    }


def serialize_project(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "description": row["description"],
        "instructions": row["instructions"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def serialize_message(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "role": row["role"],
        "content": row["content"],
        "mode": row["mode"],
        "provider": row["provider"],
        "model": row["model"],
        "sources": _loads_json(row["sources"], []),
        "image_url": row["image_url"] or "",
        "created_at": row["created_at"],
    }


def serialize_chat(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    msg_rows = conn.execute(
        "SELECT * FROM api_message WHERE chat_id = ? ORDER BY created_at ASC, id ASC",
        (row["id"],),
    ).fetchall()
    return {
        "id": int(row["id"]),
        "project_id": int(row["project_id"]) if row["project_id"] is not None else None,
        "title": row["title"],
        "pinned": bool(row["pinned"]),
        "mode": row["mode"],
        "messages": [serialize_message(m) for m in msg_rows],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


EDITABLE_EXTENSIONS = {".txt", ".md", ".csv", ".json", ".ts", ".tsx", ".js", ".jsx", ".py", ".sql"}


def is_editable_file(name: str, mime: str = "") -> bool:
    ext = Path(name or "").suffix.lower()
    return ext in EDITABLE_EXTENSIONS or (mime or "").startswith("text/") or mime == "application/json"


def serialize_library_file(row: sqlite3.Row) -> dict[str, Any]:
    file_rel = row["file"] or ""
    url = f"/media/{file_rel.lstrip('/')}" if file_rel else ""
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "category": row["category"],
        "mime_type": row["mime_type"],
        "size_bytes": int(row["size_bytes"]),
        "url": url,
        "notes": row["notes"],
        "editable": is_editable_file(row["name"], row["mime_type"]),
        "created_at": row["created_at"],
    }


def serialize_plugin(row: sqlite3.Row, installed_ids: set[str]) -> dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "description": row["description"],
        "category": row["category"],
        "provider": row["provider"],
        "version": row["version"],
        "capabilities": _loads_json(row["capabilities"], []),
        "installed": row["id"] in installed_ids,
    }


def serialize_payment(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "plan_id": row["plan_id"],
        "amount_paise": int(row["amount_paise"]),
        "currency": row["currency"],
        "status": row["status"],
        "razorpay_order_id": row["razorpay_order_id"],
        "razorpay_payment_id": row["razorpay_payment_id"],
        "receipt_no": row["receipt_no"],
        "created_at": row["created_at"],
        "paid_at": row["paid_at"],
    }


def serialize_feedback(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": int(row["id"]),
        "name": row["name"],
        "email": row["email"],
        "category": row["category"],
        "rating": int(row["rating"]),
        "message": row["message"],
        "created_at": row["created_at"],
    }


def build_bootstrap(conn: sqlite3.Connection, user_id: int, providers: list[dict[str, Any]]) -> dict[str, Any]:
    profile_data = ensure_user_defaults(conn, user_id)
    pers = conn.execute("SELECT * FROM api_personalization WHERE user_id = ?", (user_id,)).fetchone()
    settings_row = conn.execute("SELECT * FROM api_usersettings WHERE user_id = ?", (user_id,)).fetchone()
    projects = conn.execute(
        "SELECT * FROM api_project WHERE user_id = ? ORDER BY updated_at DESC, id DESC",
        (user_id,),
    ).fetchall()
    chats = conn.execute(
        "SELECT * FROM api_chat WHERE user_id = ? ORDER BY pinned DESC, updated_at DESC, id DESC",
        (user_id,),
    ).fetchall()
    files = conn.execute(
        "SELECT * FROM api_libraryfile WHERE user_id = ? ORDER BY created_at DESC, id DESC",
        (user_id,),
    ).fetchall()
    installed_rows = conn.execute(
        "SELECT plugin_id FROM api_userplugin WHERE user_id = ?",
        (user_id,),
    ).fetchall()
    installed_ids = {r["plugin_id"] for r in installed_rows}
    plugins = conn.execute("SELECT * FROM api_plugin").fetchall()
    plans = conn.execute("SELECT * FROM api_plan ORDER BY price_inr ASC").fetchall()
    payments = conn.execute(
        "SELECT * FROM api_paymentorder WHERE user_id = ? AND status = 'paid' ORDER BY paid_at DESC, id DESC",
        (user_id,),
    ).fetchall()
    feedback = conn.execute(
        "SELECT * FROM api_feedback WHERE user_id = ? ORDER BY created_at DESC, id DESC",
        (user_id,),
    ).fetchall()
    active = next((p for p in providers if p["configured"]), None)

    return {
        "user": profile_data,
        "personalization": serialize_personalization(pers),
        "settings": serialize_settings(settings_row),
        "projects": [serialize_project(p) for p in projects],
        "chats": [serialize_chat(conn, c) for c in chats],
        "library": [serialize_library_file(f) for f in files],
        "plugins": [serialize_plugin(pl, installed_ids) for pl in plugins],
        "plans": [serialize_plan(p) for p in plans],
        "payments": [serialize_payment(pm) for pm in payments],
        "feedback": [serialize_feedback(fb) for fb in feedback],
        "providers": providers,
        "active_provider": f"{active['label']} ({active['model']})" if active else "None configured",
    }
