import hashlib
import hmac
import time

from app.services.telegram import (
    SESSION_COOKIE,
    TelegramUser,
    issue_session_cookie,
    parse_session_cookie,
    verify_login_widget,
)
from tests.test_api_ai import StubClient, ask
from tests.test_referrals_and_admin import BOT_TOKEN, sign_init_data


def sign_login_widget(
    user_id: int,
    *,
    bot_token: str = BOT_TOKEN,
    auth_date: int | None = None,
    username: str = "webuser",
    first_name: str = "Web",
    photo_url: str = "https://t.me/i/userpic/320/webuser.jpg",
) -> dict[str, object]:
    ts = int(time.time()) if auth_date is None else auth_date
    payload: dict[str, object] = {
        "id": user_id,
        "auth_date": ts,
        "username": username,
        "first_name": first_name,
        "photo_url": photo_url,
    }
    data_check_string = "\n".join(
        f"{k}={v}" for k, v in sorted(payload.items()) if v is not None and v != ""
    )
    secret_key = hashlib.sha256(bot_token.encode()).digest()
    payload["hash"] = hmac.new(
        secret_key, data_check_string.encode(), hashlib.sha256
    ).hexdigest()
    return payload


def test_verify_login_widget_cases():
    now = 1_700_000_000
    valid = sign_login_widget(555001, auth_date=now - 10)
    user = verify_login_widget(valid, BOT_TOKEN, now=now)
    assert user == TelegramUser(
        id=555001,
        username="webuser",
        first_name="Web",
        photo_url="https://t.me/i/userpic/320/webuser.jpg",
    )

    # Tampered field fails.
    tampered = dict(valid, username="attacker")
    assert verify_login_widget(tampered, BOT_TOKEN, now=now) is None

    # Expired auth_date fails.
    expired = sign_login_widget(555001, auth_date=now - 90_000)
    assert verify_login_widget(expired, BOT_TOKEN, now=now) is None

    # Future skew beyond 60s fails.
    future = sign_login_widget(555001, auth_date=now + 120)
    assert verify_login_widget(future, BOT_TOKEN, now=now) is None

    # Missing bot token fails.
    assert verify_login_widget(valid, "", now=now) is None


def test_session_cookie_roundtrip_and_expiry():
    now = 1_700_000_000
    user = TelegramUser(
        id=999111,
        username="danoctua",
        first_name="Dan",
        photo_url="https://t.me/i/userpic/320/danoctua.jpg",
    )
    token = issue_session_cookie(user, "secret-1", now=now)
    assert parse_session_cookie(token, "secret-1", now=now + 100) == user
    assert parse_session_cookie(token, "secret-2", now=now + 100) is None
    assert parse_session_cookie(token, "secret-1", now=now + 31 * 86400) is None

    encoded, sig = token.split(".", 1)
    bad_sig = ("0" if sig[0] != "0" else "1") + sig[1:]
    assert parse_session_cookie(f"{encoded}.{bad_sig}", "secret-1", now=now + 100) is None
    assert parse_session_cookie("not-a-token", "secret-1", now=now + 100) is None


async def test_web_telegram_login_logout_and_admin_access(make_client, db):
    admin_id = 888001
    client = make_client(
        StubClient(),
        ai_credits_per_week=3,
        telegram_bot_token=BOT_TOKEN,
        telegram_bot_username="krynica_bot",
        admin_telegram_ids=str(admin_id),
    )

    # Spend one anonymous credit first under krynica_vid.
    anon = await client.get("/api/ai-credits")
    assert anon.status_code == 200
    assert anon.json()["user"] is None
    assert anon.json()["bot_username"] == "krynica_bot"
    assert (await ask(client, "словаа")).json()["credits"]["remaining"] == 2
    assert (await client.get("/api/admin/overview")).status_code == 403

    # Invalid widget payload is rejected with 401.
    bad_login = await client.post(
        "/api/auth/telegram",
        json=dict(sign_login_widget(admin_id), hash="0" * 64),
    )
    assert bad_login.status_code == 401
    assert bad_login.json()["detail"] == "invalid_telegram_auth"

    # Valid widget login sets krynica_session, upserts users, and switches to tg:<id>.
    login = await client.post("/api/auth/telegram", json=sign_login_widget(admin_id))
    assert login.status_code == 200
    assert SESSION_COOKIE in login.cookies
    body = login.json()
    assert body["remaining"] == 3
    assert body["is_admin"] is True
    assert body["user"] == {
        "id": admin_id,
        "username": "webuser",
        "first_name": "Web",
        "photo_url": "https://t.me/i/userpic/320/webuser.jpg",
    }

    row = await db.fetchrow("SELECT * FROM users WHERE telegram_user_id = $1", admin_id)
    assert row is not None
    assert row["username"] == "webuser" and row["paid_credits"] == 0

    # Admin route now works on desktop web via session cookie.
    assert (await client.get("/api/admin/overview")).status_code == 200

    # Spending as signed-in user charges tg:<id>, leaving anonymous quota untouched.
    assert (await ask(client, "словаб")).json()["credits"]["remaining"] == 2
    subjects = {r[0] for r in await db.fetch("SELECT subject FROM ai_credits")}
    assert f"tg:{admin_id}" in subjects

    # Logout clears krynica_session and returns to the anonymous cookie balance (2 left).
    logout = await client.post("/api/auth/logout")
    assert logout.status_code == 200
    assert logout.json()["user"] is None
    assert logout.json()["is_admin"] is False
    assert logout.json()["remaining"] == 2
    assert (await client.get("/api/admin/overview")).status_code == 403


async def test_mini_app_init_data_takes_precedence_and_upserts_user(make_client, db):
    client = make_client(
        StubClient(),
        ai_credits_per_week=2,
        telegram_bot_token=BOT_TOKEN,
    )
    # Log in on web as user 1001.
    login = await client.post("/api/auth/telegram", json=sign_login_widget(1001))
    assert login.status_code == 200

    # Mini App header for user 2002 overrides the web session cookie.
    tma_headers = {"X-Telegram-Init-Data": sign_init_data(2002, username="tmauser")}
    res = await client.get("/api/ai-credits", headers=tma_headers)
    assert res.status_code == 200
    assert res.json()["user"]["id"] == 2002
    assert res.json()["user"]["username"] == "tmauser"

    ids = {r[0] for r in await db.fetch("SELECT telegram_user_id FROM users")}
    assert ids == {1001, 2002}
