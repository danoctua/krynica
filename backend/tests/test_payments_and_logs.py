import json

from app.services import credits
from tests.test_api_ai import ANSWER, StubClient
from tests.test_referrals_and_admin import BOT_TOKEN, sign_init_data


class StubTelegramBot:
    def __init__(self, invoice_url: str = "https://t.me/$testinvoice123"):
        self.invoice_url = invoice_url
        self.invoices: list[dict] = []
        self.pre_checkouts: list[dict] = []
        self.inline_answers: list[dict] = []

    async def create_invoice_link(
        self,
        bot_token: str,
        *,
        title: str,
        description: str,
        payload: str,
        stars: int,
    ) -> str:
        self.invoices.append(
            {
                "bot_token": bot_token,
                "title": title,
                "description": description,
                "payload": payload,
                "stars": stars,
            }
        )
        return self.invoice_url

    async def answer_pre_checkout_query(
        self,
        bot_token: str,
        pre_checkout_query_id: str,
        *,
        ok: bool,
        error_message: str | None = None,
    ) -> None:
        self.pre_checkouts.append(
            {
                "query_id": pre_checkout_query_id,
                "ok": ok,
                "error_message": error_message,
            }
        )

    async def refund_star_payment(
        self,
        bot_token: str,
        *,
        user_id: int,
        telegram_payment_charge_id: str,
    ) -> None:
        return None

    async def answer_inline_query(
        self,
        bot_token: str,
        inline_query_id: str,
        *,
        results: list[dict],
        cache_time: int = 300,
    ) -> None:
        self.inline_answers.append(
            {
                "bot_token": bot_token,
                "inline_query_id": inline_query_id,
                "results": results,
                "cache_time": cache_time,
            }
        )


async def test_two_bucket_spending_and_credit_events(make_client, db):
    tg_id = 600101
    headers = {"X-Telegram-Init-Data": sign_init_data(tg_id, username="buyer")}
    client = make_client(
        StubClient(),
        ai_credits_per_week=1,
        telegram_bot_token=BOT_TOKEN,
    )

    # Ensure user exists and grant 2 purchased credits.
    assert (await client.get("/api/ai-credits", headers=headers)).status_code == 200
    await db.execute("UPDATE users SET paid_credits = 2 WHERE telegram_user_id = $1", tg_id)

    initial = (await client.get("/api/ai-credits", headers=headers)).json()
    assert initial["free_remaining"] == 1
    assert initial["paid_remaining"] == 2
    assert initial["remaining"] == 3

    # First AI call spends free weekly credit first.
    first = await client.post("/api/ai-analyze", headers=headers, json={"q": "словаа"})
    assert first.status_code == 200
    assert first.json()["credits"]["free_remaining"] == 0
    assert first.json()["credits"]["paid_remaining"] == 2
    assert first.json()["credits"]["remaining"] == 2
    assert first.json()["credits"]["user"]["id"] == tg_id

    # Second AI call spends from paid_credits.
    second = await client.post("/api/ai-analyze", headers=headers, json={"q": "словаб"})
    assert second.status_code == 200
    assert second.json()["credits"]["free_remaining"] == 0
    assert second.json()["credits"]["paid_remaining"] == 1
    assert second.json()["credits"]["remaining"] == 1

    # Third AI call spends the last paid credit.
    third = await client.post("/api/ai-analyze", headers=headers, json={"q": "словав"})
    assert third.status_code == 200
    assert third.json()["credits"]["remaining"] == 0

    # Fourth AI call is rejected with 429 no_credits.
    fourth = await client.post("/api/ai-analyze", headers=headers, json={"q": "словаг"})
    assert fourth.status_code == 429 and fourth.json()["detail"] == "no_credits"

    events = await db.fetch(
        "SELECT kind, bucket, delta, action, ref FROM credit_events "
        "WHERE telegram_user_id = $1 ORDER BY id",
        tg_id,
    )
    assert [(e["kind"], e["bucket"], e["delta"], e["action"], e["ref"]) for e in events] == [
        ("spend", "free", -1, "word_analyze", ""),
        ("spend", "paid", -1, "word_analyze", ""),
        ("spend", "paid", -1, "word_analyze", ""),
    ]


async def test_paid_credit_refund_on_ai_failure(make_client, db):
    tg_id = 600202
    headers = {"X-Telegram-Init-Data": sign_init_data(tg_id)}
    stub = StubClient(json.dumps(ANSWER, ensure_ascii=False), RuntimeError("boom"))
    client = make_client(stub, ai_credits_per_week=1, telegram_bot_token=BOT_TOKEN)

    await client.get("/api/ai-credits", headers=headers)
    await db.execute("UPDATE users SET paid_credits = 1 WHERE telegram_user_id = $1", tg_id)

    # Spend free credit, then fail on paid credit -> paid bucket must be refunded.
    ok_res = await client.post("/api/ai-analyze", headers=headers, json={"q": "словаа"})
    assert ok_res.status_code == 200
    fail_res = await client.post("/api/ai-analyze", headers=headers, json={"q": "словаб"})
    assert fail_res.status_code == 502

    bal = (await client.get("/api/ai-credits", headers=headers)).json()
    assert bal["free_remaining"] == 0
    assert bal["paid_remaining"] == 1

    rows = await db.fetch(
        "SELECT kind, bucket, delta FROM credit_events WHERE telegram_user_id = $1 ORDER BY id",
        tg_id,
    )
    assert [(r["kind"], r["bucket"], r["delta"]) for r in rows] == [
        ("spend", "free", -1),
    ]


async def test_stars_invoice_creation_and_webhook_settlement(make_client, db):
    tg_id = 600303
    webhook_secret = "hook-secret-123"
    headers = {"X-Telegram-Init-Data": sign_init_data(tg_id, username="stars_user")}
    bot = StubTelegramBot("https://t.me/$stars42")
    client = make_client(
        StubClient(),
        telegram_bot=bot,
        ai_credits_per_week=1,
        telegram_bot_token=BOT_TOKEN,
        telegram_webhook_secret=webhook_secret,
    )

    # Unauthenticated invoice request fails with 401.
    unauth = await client.post("/api/payments/stars/invoice", json={"pack_id": "pack_5"})
    assert unauth.status_code == 401

    # Invalid pack fails with 400.
    bad_pack = await client.post(
        "/api/payments/stars/invoice", headers=headers, json={"pack_id": "pack_999"}
    )
    assert bad_pack.status_code == 400

    # Valid invoice creation creates pending star_payments row and returns URL.
    created = await client.post(
        "/api/payments/stars/invoice", headers=headers, json={"pack_id": "pack_5"}
    )
    assert created.status_code == 200
    inv = created.json()
    assert inv["invoice_url"] == "https://t.me/$stars42"
    assert inv["pack"]["credits"] == 5 and inv["pack"]["stars"] == 15
    payload = bot.invoices[0]["payload"]

    # Webhook rejects missing/invalid secret token.
    assert (await client.post("/api/telegram/webhook", json={})).status_code == 403
    assert (
        await client.post(
            "/api/telegram/webhook",
            headers={"X-Telegram-Bot-Api-Secret-Token": "wrong"},
            json={},
        )
    ).status_code == 403

    hook_headers = {"X-Telegram-Bot-Api-Secret-Token": webhook_secret}

    # Pre-checkout with mismatched amount responds ok=False.
    await client.post(
        "/api/telegram/webhook",
        headers=hook_headers,
        json={
            "pre_checkout_query": {
                "id": "pcq_bad",
                "from": {"id": tg_id},
                "currency": "XTR",
                "total_amount": 1,
                "invoice_payload": payload,
            }
        },
    )
    assert bot.pre_checkouts[-1] == {
        "query_id": "pcq_bad",
        "ok": False,
        "error_message": "Плацёж не знойдзены або несапраўдны.",
    }

    # Valid pre-checkout responds ok=True.
    await client.post(
        "/api/telegram/webhook",
        headers=hook_headers,
        json={
            "pre_checkout_query": {
                "id": "pcq_ok",
                "from": {"id": tg_id},
                "currency": "XTR",
                "total_amount": 15,
                "invoice_payload": payload,
            }
        },
    )
    assert bot.pre_checkouts[-1] == {"query_id": "pcq_ok", "ok": True, "error_message": None}

    # Successful payment credits paid_credits and logs purchase; replay is idempotent.
    payment_update = {
        "message": {
            "from": {"id": tg_id},
            "successful_payment": {
                "currency": "XTR",
                "total_amount": 15,
                "invoice_payload": payload,
                "telegram_payment_charge_id": "tg_charge_abc",
            },
        }
    }
    assert (
        await client.post("/api/telegram/webhook", headers=hook_headers, json=payment_update)
    ).status_code == 200
    assert (
        await client.post("/api/telegram/webhook", headers=hook_headers, json=payment_update)
    ).status_code == 200

    async with client._transport.app.state.sessions() as session:
        assert await credits.paid_balance(session, tg_id) == 5

    payment_row = await db.fetchrow(
        "SELECT status, telegram_payment_charge_id FROM star_payments WHERE payload = $1", payload
    )
    assert payment_row["status"] == "paid"
    assert payment_row["telegram_payment_charge_id"] == "tg_charge_abc"


async def test_profile_endpoint_returns_balance_packs_and_chronological_events(
    make_client, db
):
    tg_id = 600404
    webhook_secret = "hook-secret-456"
    headers = {"X-Telegram-Init-Data": sign_init_data(tg_id, username="prof_user")}
    bot = StubTelegramBot("https://t.me/$prof1")
    client = make_client(
        StubClient(),
        telegram_bot=bot,
        ai_credits_per_week=2,
        telegram_bot_token=BOT_TOKEN,
        telegram_webhook_secret=webhook_secret,
    )

    # Spend 1 free credit, then purchase 1 Star credit.
    spend_res = await client.post("/api/ai-analyze", headers=headers, json={"q": "словаа"})
    assert spend_res.status_code == 200
    await client.post("/api/payments/stars/invoice", headers=headers, json={"pack_id": "pack_1"})
    payload = bot.invoices[0]["payload"]
    await client.post(
        "/api/telegram/webhook",
        headers={"X-Telegram-Bot-Api-Secret-Token": webhook_secret},
        json={
            "message": {
                "from": {"id": tg_id},
                "successful_payment": {
                    "currency": "XTR",
                    "total_amount": 3,
                    "invoice_payload": payload,
                    "telegram_payment_charge_id": "tg_charge_prof",
                },
            }
        },
    )

    prof = await client.get("/api/profile", headers=headers)
    assert prof.status_code == 200
    body = prof.json()
    assert body["stars_enabled"] is True
    assert body["stars_per_credit"] == 3
    assert body["min_credits"] == 1
    assert body["max_credits"] == 500
    assert body["active_referral"] is None
    assert [p["id"] for p in body["packs"]] == ["pack_1", "pack_5", "pack_20"]
    assert body["credits"]["free_remaining"] == 1
    assert body["credits"]["paid_remaining"] == 1
    assert body["credits"]["remaining"] == 2
    assert [(e["kind"], e["bucket"], e["delta"]) for e in body["events"]] == [
        ("purchase", "paid", 1),
        ("spend", "free", -1),
    ]

    # Activating/clearing a referral code updates active_referral in GET /api/profile.
    await db.execute(
        "INSERT INTO referral_codes (code, label, extra_credits) VALUES ($1, $2, $3)",
        "promo3",
        "Promo 3",
        5,
    )
    assert (
        await client.post("/api/referral", headers=headers, json={"code": "  PROMO3  "})
    ).status_code == 200
    prof_with_ref = await client.get("/api/profile", headers=headers)
    assert prof_with_ref.status_code == 200
    assert prof_with_ref.json()["active_referral"] == "promo3"
    assert (await client.delete("/api/referral")).status_code == 200
    prof_cleared = await client.get("/api/profile", headers=headers)
    assert prof_cleared.status_code == 200
    assert prof_cleared.json()["active_referral"] is None


async def test_custom_credits_invoice_and_validation(make_client, db):
    tg_id = 600505
    webhook_secret = "hook-secret-789"
    headers = {"X-Telegram-Init-Data": sign_init_data(tg_id, username="custom_user")}
    bot = StubTelegramBot("https://t.me/$custom10")
    client = make_client(
        StubClient(),
        telegram_bot=bot,
        telegram_bot_token=BOT_TOKEN,
        telegram_webhook_secret=webhook_secret,
        stars_per_credit=2,
    )

    assert (
        await client.post("/api/payments/stars/invoice", headers=headers, json={})
    ).status_code == 422
    assert (
        await client.post("/api/payments/stars/invoice", headers=headers, json={"credits": 0})
    ).status_code == 422
    assert (
        await client.post("/api/payments/stars/invoice", headers=headers, json={"credits": 501})
    ).status_code == 422

    one = await client.post(
        "/api/payments/stars/invoice", headers=headers, json={"credits": 1}
    )
    assert one.status_code == 200
    assert one.json()["pack"] == {
        "id": "custom_1",
        "credits": 1,
        "stars": 2,
        "title": "1 крэдыт",
    }

    ten = await client.post(
        "/api/payments/stars/invoice", headers=headers, json={"credits": 10}
    )
    assert ten.status_code == 200
    assert ten.json()["pack"] == {
        "id": "custom_10",
        "credits": 10,
        "stars": 20,
        "title": "10 крэдытаў",
    }
    row = await db.fetchrow(
        "SELECT pack_id, credits_amount, stars_amount FROM star_payments WHERE id = $1",
        ten.json()["payment_id"],
    )
    assert row["pack_id"] == "custom_10"
    assert row["credits_amount"] == 10 and row["stars_amount"] == 20


async def test_text_check_credit_scaling_split_and_refund(make_client, db):
    tg_id = 600606
    headers = {"X-Telegram-Init-Data": sign_init_data(tg_id, username="writer")}
    ok_reply = json.dumps({"corrected_text": "Прывітанне!", "edits": []}, ensure_ascii=False)
    stub = StubClient(ok_reply, ok_reply, RuntimeError("boom"))
    client = make_client(stub, ai_credits_per_week=2, telegram_bot_token=BOT_TOKEN)

    await client.get("/api/ai-credits", headers=headers)
    await db.execute("UPDATE users SET paid_credits = 2 WHERE telegram_user_id = $1", tg_id)

    # 200 chars -> 1 credit (leaves 1 free + 2 paid).
    res_200 = await client.post(
        "/api/ai-check-text",
        headers=headers,
        json={"text": "а" * 200, "standard": "official"},
    )
    assert res_200.status_code == 200
    assert res_200.json()["credits"]["free_remaining"] == 1
    assert res_200.json()["credits"]["paid_remaining"] == 2

    # 201 chars -> 2 credits: splits 1 free + 1 paid atomically (leaves 0 free + 1 paid).
    res_201 = await client.post(
        "/api/ai-check-text",
        headers=headers,
        json={"text": "а" * 201, "standard": "official"},
    )
    assert res_201.status_code == 200
    assert res_201.json()["credits"]["free_remaining"] == 0
    assert res_201.json()["credits"]["paid_remaining"] == 1

    # 401 chars -> 3 credits, only 1 left -> 429 no_credits with remaining=1 untouched.
    too_costly = await client.post(
        "/api/ai-check-text",
        headers=headers,
        json={"text": "а" * 401, "standard": "official"},
    )
    assert too_costly.status_code == 429
    assert too_costly.json()["detail"] == "no_credits"
    assert too_costly.json()["credits"]["remaining"] == 1

    # Up to 4096 chars accepted; 4097 rejected with 422.
    assert (
        await client.post(
            "/api/text-scan",
            json={"text": "а" * 4096, "standard": "official"},
        )
    ).status_code == 200
    assert (
        await client.post(
            "/api/text-scan",
            json={"text": "а" * 4097, "standard": "official"},
        )
    ).status_code == 422

    # Failed 1-credit text check (stub's 3rd reply raises) refunds the paid credit.
    failed = await client.post(
        "/api/ai-check-text",
        headers=headers,
        json={"text": "а" * 10, "standard": "official"},
    )
    assert failed.status_code == 502
    assert (await client.get("/api/ai-credits", headers=headers)).json()["paid_remaining"] == 1

    events = await db.fetch(
        "SELECT kind, bucket, delta, action, ref FROM credit_events "
        "WHERE telegram_user_id = $1 ORDER BY id",
        tg_id,
    )
    assert [(e["kind"], e["bucket"], e["delta"], e["action"], e["ref"]) for e in events] == [
        ("spend", "free", -1, "text_check", ""),
        ("spend", "free", -1, "text_check", ""),
        ("spend", "paid", -1, "text_check", ""),
    ]
