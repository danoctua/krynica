import hashlib
import hmac
import json
import time
from urllib.parse import urlencode

from app.services.telegram import verify_init_data
from tests.test_api_ai import StubClient

BOT_TOKEN = "123456:TEST-BOT-TOKEN"
ADMIN_ID = 111222333
USER_ID = 444555666


def sign_init_data(
    user_id: int,
    *,
    bot_token: str = BOT_TOKEN,
    auth_date: int | None = None,
    username: str = "tester",
) -> str:
    ts = int(time.time()) if auth_date is None else auth_date
    fields = {
        "auth_date": str(ts),
        "query_id": "AAHdF6IQAAAAAN0XohDhrOrc",
        "user": json.dumps({"id": user_id, "username": username, "first_name": "Test"}),
    }
    data_check_string = "\n".join(f"{k}={fields[k]}" for k in sorted(fields))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def test_verify_init_data_cases():
    now = 1_700_000_000
    valid = sign_init_data(ADMIN_ID, auth_date=now - 10)
    user = verify_init_data(valid, BOT_TOKEN, now=now)
    assert user is not None and user.id == ADMIN_ID and user.username == "tester"

    # Tampered signature fails.
    tampered = valid.replace("tester", "other")
    assert verify_init_data(tampered, BOT_TOKEN, now=now) is None

    # Expired auth_date fails.
    expired = sign_init_data(ADMIN_ID, auth_date=now - 90_000)
    assert verify_init_data(expired, BOT_TOKEN, now=now) is None

    # Missing bot token fails.
    assert verify_init_data(valid, "", now=now) is None


async def test_admin_auth_and_crud(make_client):
    client = make_client(
        StubClient(),
        telegram_bot_token=BOT_TOKEN,
        admin_telegram_ids=str(ADMIN_ID),
    )
    admin_headers = {"X-Telegram-Init-Data": sign_init_data(ADMIN_ID)}
    user_headers = {"X-Telegram-Init-Data": sign_init_data(USER_ID)}

    assert (await client.get("/api/admin/overview")).status_code == 403
    assert (await client.get("/api/admin/overview", headers=user_headers)).status_code == 403

    admin_credits = (await client.get("/api/ai-credits", headers=admin_headers)).json()
    assert admin_credits["is_admin"] is True
    user_credits = (await client.get("/api/ai-credits", headers=user_headers)).json()
    assert user_credits["is_admin"] is False

    # Bounds validation (1..10000).
    bad_low = await client.post(
        "/api/admin/codes",
        headers=admin_headers,
        json={"code": "friends", "extra_credits": 0},
    )
    assert bad_low.status_code == 422
    bad_high = await client.post(
        "/api/admin/codes",
        headers=admin_headers,
        json={"code": "friends", "extra_credits": 10001},
    )
    assert bad_high.status_code == 422

    # Create referral code (default 10).
    created = await client.post(
        "/api/admin/codes",
        headers=admin_headers,
        json={"code": "friends", "label": "Friends"},
    )
    assert created.status_code == 201
    assert created.json()["extra_credits"] == 10
    assert created.json()["limit"] == 20

    # Update extra_credits up to 10000 and disable/enable.
    updated = await client.patch(
        "/api/admin/codes/friends",
        headers=admin_headers,
        json={"extra_credits": 10000, "enabled": False},
    )
    assert updated.status_code == 200
    assert updated.json()["extra_credits"] == 10000
    assert updated.json()["enabled"] is False

    # Telegram grant CRUD.
    grant = await client.post(
        "/api/admin/telegram",
        headers=admin_headers,
        json={"telegram_user_id": USER_ID, "label": "Friend TG", "extra_credits": 50},
    )
    assert grant.status_code == 201
    assert grant.json()["limit"] == 60

    overview = await client.get("/api/admin/overview", headers=admin_headers)
    assert overview.status_code == 200
    assert len(overview.json()["codes"]) == 1
    assert len(overview.json()["telegram_grants"]) == 1

    deleted_code = await client.delete("/api/admin/codes/friends", headers=admin_headers)
    assert deleted_code.status_code == 204
    deleted_grant = await client.delete(f"/api/admin/telegram/{USER_ID}", headers=admin_headers)
    assert deleted_grant.status_code == 204


async def test_referral_shared_pool_and_disable(make_client):
    admin_headers = {"X-Telegram-Init-Data": sign_init_data(ADMIN_ID)}
    tg_a = {"X-Telegram-Init-Data": sign_init_data(777101)}
    tg_b = {"X-Telegram-Init-Data": sign_init_data(777102)}
    admin = make_client(
        StubClient(),
        ai_credits_per_week=1,
        telegram_bot_token=BOT_TOKEN,
        admin_telegram_ids=str(ADMIN_ID),
    )
    await admin.post(
        "/api/admin/codes",
        headers=admin_headers,
        json={"code": "vipgroup", "label": "Group", "extra_credits": 2},
    )

    visitor_a = make_client(
        StubClient(), ip="198.51.100.1", ai_credits_per_week=1, telegram_bot_token=BOT_TOKEN
    )
    visitor_b = make_client(
        StubClient(), ip="198.51.100.2", ai_credits_per_week=1, telegram_bot_token=BOT_TOKEN
    )

    # Unauthenticated promo activation is rejected / redirected to /profile.
    unauth_link = await visitor_a.get("/api/ref/vipgroup", follow_redirects=False)
    assert unauth_link.status_code == 302 and unauth_link.headers["location"] == "/profile"
    unauth_post = await visitor_b.post("/api/referral", json={"code": "vipgroup"})
    assert unauth_post.status_code == 401 and unauth_post.json()["detail"] == "auth_required"

    # Authenticated visitors redeem via /api/ref/vipgroup and POST /api/referral.
    redir = await visitor_a.get("/api/ref/vipgroup", headers=tg_a, follow_redirects=False)
    assert redir.status_code == 302
    assert "krynica_ref=vipgroup" in redir.headers["set-cookie"]

    redeem_b = await visitor_b.post("/api/referral", headers=tg_b, json={"code": "vipgroup"})
    assert redeem_b.status_code == 200
    assert redeem_b.json()["limit"] == 3 and redeem_b.json()["remaining"] == 3

    # Shared pool: A uses 1, B uses 1 -> 1 remaining for both, 2 used in overview.
    res_a = await visitor_a.post("/api/ai-analyze", headers=tg_a, json={"q": "абракадабра"})
    assert res_a.status_code == 200
    res_b = await visitor_b.post("/api/ai-analyze", headers=tg_b, json={"q": "бязглуздзіца"})
    assert res_b.status_code == 200

    overview = (await admin.get("/api/admin/overview", headers=admin_headers)).json()
    assert overview["codes"][0]["used_this_week"] == 2
    assert (await visitor_a.get("/api/ai-credits", headers=tg_a)).json()["remaining"] == 1

    # Disabling immediately revokes the extra quota; visitors fall back to personal quota (1).
    await admin.patch("/api/admin/codes/vipgroup", headers=admin_headers, json={"enabled": False})
    credits_a = (await visitor_a.get("/api/ai-credits", headers=tg_a)).json()
    assert credits_a["limit"] == 1 and credits_a["remaining"] == 1


async def test_referral_lockout_after_five_invalid_attempts(make_client):
    admin_headers = {"X-Telegram-Init-Data": sign_init_data(ADMIN_ID)}
    tg_headers = {"X-Telegram-Init-Data": sign_init_data(777201)}
    client = make_client(
        StubClient(),
        ai_credits_per_week=1,
        telegram_bot_token=BOT_TOKEN,
        admin_telegram_ids=str(ADMIN_ID),
    )
    await client.post(
        "/api/admin/codes",
        headers=admin_headers,
        json={"code": "goodcode", "label": "Good", "extra_credits": 5},
    )

    for idx in range(5):
        bad = await client.post("/api/referral", headers=tg_headers, json={"code": f"nope{idx}"})
        assert bad.status_code == 404 and bad.json()["detail"] == "invalid_code"

    # 6th attempt is locked out for the 5-minute window even with a valid code.
    locked = await client.post("/api/referral", headers=tg_headers, json={"code": "goodcode"})
    assert locked.status_code == 429 and locked.json()["detail"] == "rate_limited"
    assert int(locked.headers["retry-after"]) > 0

    locked_link = await client.get("/api/ref/goodcode", headers=tg_headers, follow_redirects=False)
    assert locked_link.status_code == 302
    assert locked_link.headers["location"] == "/?ref=rate_limited"


async def test_telegram_grant_measurement_and_global_cap(make_client):
    admin_headers = {"X-Telegram-Init-Data": sign_init_data(ADMIN_ID)}
    tg_headers = {"X-Telegram-Init-Data": sign_init_data(USER_ID)}

    client = make_client(
        StubClient(),
        ai_credits_per_week=1,
        ai_global_per_day=2,
        telegram_bot_token=BOT_TOKEN,
        admin_telegram_ids=str(ADMIN_ID),
    )
    await client.post(
        "/api/admin/telegram",
        headers=admin_headers,
        json={"telegram_user_id": USER_ID, "label": "Me", "extra_credits": 100},
    )

    assert (await client.get("/api/ai-credits", headers=tg_headers)).json()["limit"] == 101

    first = await client.post("/api/ai-analyze", headers=tg_headers, json={"q": "словаа"})
    assert first.status_code == 200
    second = await client.post("/api/ai-analyze", headers=tg_headers, json={"q": "словаб"})
    assert second.status_code == 200

    # Global daily cap (2) still applies even with 101 weekly credits.
    capped = await client.post("/api/ai-analyze", headers=tg_headers, json={"q": "словав"})
    assert capped.status_code == 429 and capped.json()["detail"] == "rate_limited"

    overview = (await client.get("/api/admin/overview", headers=admin_headers)).json()
    assert overview["telegram_grants"][0]["used_this_week"] == 2
    assert overview["global_used_today"] == 2

    # Disabling revokes the Telegram grant immediately.
    await client.patch(
        f"/api/admin/telegram/{USER_ID}", headers=admin_headers, json={"enabled": False}
    )
    assert (await client.get("/api/ai-credits", headers=tg_headers)).json()["limit"] == 1


async def test_telegram_users_without_grant_use_tg_identity(make_client, db):
    tg_one = {"X-Telegram-Init-Data": sign_init_data(777001)}
    tg_two = {"X-Telegram-Init-Data": sign_init_data(777002)}

    wifi = make_client(
        StubClient(),
        ip="198.51.100.88",
        ai_credits_per_week=2,
        telegram_bot_token=BOT_TOKEN,
    )
    # GET /api/ai-credits with Telegram auth does not issue a web visitor cookie.
    credits_one = await wifi.get("/api/ai-credits", headers=tg_one)
    assert credits_one.status_code == 200
    assert "krynica_vid" not in credits_one.cookies

    assert (await wifi.post("/api/ai-analyze", headers=tg_one, json={"q": "словаа"})).json()[
        "credits"
    ]["remaining"] == 1
    # Second Telegram user on the same IP gets an independent tg:<id> quota.
    assert (await wifi.get("/api/ai-credits", headers=tg_two)).json()["remaining"] == 2

    # Same Telegram user on a different IP keeps their usage.
    cellular = make_client(
        StubClient(),
        ip="203.0.113.99",
        ai_credits_per_week=2,
        telegram_bot_token=BOT_TOKEN,
    )
    assert (await cellular.get("/api/ai-credits", headers=tg_one)).json()["remaining"] == 1
    subjects = {r[0] for r in await db.fetch("SELECT subject FROM ai_credits")}
    assert subjects == {"tg:777001"}
