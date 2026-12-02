"""Telegram Mini App initData and Web Login Widget signature verification."""

import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl

from fastapi import Request
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

MAX_AGE_SECONDS = 86400
FUTURE_SKEW_SECONDS = 60
SESSION_COOKIE = "krynica_session"
SESSION_MAX_AGE = 30 * 24 * 60 * 60


@dataclass(frozen=True)
class TelegramUser:
    id: int
    username: str | None = None
    first_name: str | None = None
    photo_url: str | None = None


def verify_init_data(
    init_data: str,
    bot_token: str,
    now: float | None = None,
    max_age: int = MAX_AGE_SECONDS,
) -> TelegramUser | None:
    """Verify Telegram WebApp initData HMAC-SHA256 and return the user, or None."""
    if not init_data or not bot_token:
        return None
    pairs = parse_qsl(init_data, keep_blank_values=True)
    data = dict(pairs)
    received_hash = data.get("hash")
    auth_date_raw = data.get("auth_date")
    user_raw = data.get("user")
    if not received_hash or not auth_date_raw or not user_raw:
        return None
    try:
        auth_date = int(auth_date_raw)
    except ValueError:
        return None
    current = time.time() if now is None else now
    if auth_date > current + FUTURE_SKEW_SECONDS or current - auth_date > max_age:
        return None

    data_check_string = "\n".join(
        f"{k}={v}" for k, v in sorted(pairs, key=lambda item: item[0]) if k != "hash"
    )
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    expected_hash = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected_hash, received_hash):
        return None

    try:
        user_data = json.loads(user_raw)
        user_id = int(user_data["id"])
    except (ValueError, TypeError, KeyError):
        return None
    if user_id <= 0:
        return None
    return TelegramUser(
        id=user_id,
        username=user_data.get("username"),
        first_name=user_data.get("first_name"),
        photo_url=user_data.get("photo_url"),
    )


def _opt_str(value: object) -> str | None:
    if isinstance(value, str) and value:
        return value
    return None


def verify_login_widget(
    payload: dict[str, object],
    bot_token: str,
    now: float | None = None,
    max_age: int = MAX_AGE_SECONDS,
) -> TelegramUser | None:
    """Verify Telegram Login Widget HMAC-SHA256 payload and return the user, or None."""
    if not bot_token or not payload:
        return None
    received_hash = payload.get("hash")
    raw_id = payload.get("id")
    raw_auth_date = payload.get("auth_date")
    if (
        not isinstance(received_hash, str)
        or not received_hash
        or raw_id is None
        or isinstance(raw_id, bool)
        or raw_auth_date is None
        or isinstance(raw_auth_date, bool)
    ):
        return None
    try:
        user_id = int(raw_id)  # type: ignore[arg-type]
        auth_date = int(raw_auth_date)  # type: ignore[arg-type]
    except (ValueError, TypeError):
        return None
    if user_id <= 0:
        return None
    current = time.time() if now is None else now
    if auth_date > current + FUTURE_SKEW_SECONDS or current - auth_date > max_age:
        return None

    data_check_string = "\n".join(
        f"{k}={v}"
        for k, v in sorted(payload.items())
        if k != "hash" and v is not None and v != ""
    )
    secret_key = hashlib.sha256(bot_token.encode()).digest()
    expected = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, received_hash):
        return None

    return TelegramUser(
        id=user_id,
        username=_opt_str(payload.get("username")),
        first_name=_opt_str(payload.get("first_name")),
        photo_url=_opt_str(payload.get("photo_url")),
    )


def _sign_session(encoded: str, secret: str) -> str:
    return hmac.new(secret.encode(), f"tg_session:{encoded}".encode(), hashlib.sha256).hexdigest()[
        :32
    ]


def issue_session_cookie(user: TelegramUser, secret: str, now: float | None = None) -> str:
    current = int(time.time() if now is None else now)
    body = json.dumps(
        {
            "id": user.id,
            "u": user.username or "",
            "f": user.first_name or "",
            "p": user.photo_url or "",
            "exp": current + SESSION_MAX_AGE,
        },
        separators=(",", ":"),
        ensure_ascii=False,
    ).encode()
    encoded = base64.urlsafe_b64encode(body).rstrip(b"=").decode()
    return f"{encoded}.{_sign_session(encoded, secret)}"


def parse_session_cookie(
    raw: str | None, secret: str, now: float | None = None
) -> TelegramUser | None:
    if not raw or not secret or "." not in raw:
        return None
    encoded, sig = raw.split(".", 1)
    if not encoded or not hmac.compare_digest(sig, _sign_session(encoded, secret)):
        return None
    try:
        padded = encoded + "=" * (-len(encoded) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded))
        if not isinstance(data, dict):
            return None
        user_id = int(data["id"])
        exp = int(data["exp"])
    except (ValueError, TypeError, KeyError):
        return None
    current = time.time() if now is None else now
    if user_id <= 0 or exp <= current:
        return None
    return TelegramUser(
        id=user_id,
        username=_opt_str(data.get("u")),
        first_name=_opt_str(data.get("f")),
        photo_url=_opt_str(data.get("p")),
    )


def telegram_user_from_request(request: Request) -> TelegramUser | None:
    settings = request.app.state.settings
    raw = request.headers.get("x-telegram-init-data", "").strip()
    if raw:
        return verify_init_data(raw, settings.telegram_bot_token)
    return parse_session_cookie(request.cookies.get(SESSION_COOKIE), settings.ip_hash_secret)


async def upsert_user(session: AsyncSession, user: TelegramUser) -> None:
    await session.execute(
        text(
            "INSERT INTO users (telegram_user_id, username, first_name, photo_url, last_seen_at) "
            "VALUES (:id, :username, :first_name, :photo_url, now()) "
            "ON CONFLICT (telegram_user_id) DO UPDATE SET "
            "username = EXCLUDED.username, "
            "first_name = EXCLUDED.first_name, "
            "photo_url = CASE WHEN EXCLUDED.photo_url <> '' THEN EXCLUDED.photo_url "
            "ELSE users.photo_url END, "
            "last_seen_at = now()"
        ),
        {
            "id": user.id,
            "username": user.username or "",
            "first_name": user.first_name or "",
            "photo_url": user.photo_url or "",
        },
    )
