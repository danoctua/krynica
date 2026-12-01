"""Telegram Mini App initData signature verification."""

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl

from fastapi import Request

MAX_AGE_SECONDS = 86400
FUTURE_SKEW_SECONDS = 60


@dataclass(frozen=True)
class TelegramUser:
    id: int
    username: str | None = None
    first_name: str | None = None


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
    )


def telegram_user_from_request(request: Request) -> TelegramUser | None:
    raw = request.headers.get("x-telegram-init-data", "").strip()
    if not raw:
        return None
    return verify_init_data(raw, request.app.state.settings.telegram_bot_token)
