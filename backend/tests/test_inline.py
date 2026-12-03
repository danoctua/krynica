import base64
from urllib.parse import parse_qs, quote, urlparse

import pytest

from tests.test_api_ai import StubClient
from tests.test_payments_and_logs import StubTelegramBot
from tests.test_referrals_and_admin import BOT_TOKEN


def _inline_client(make_client, bot: StubTelegramBot, **overrides):
    defaults = {
        "telegram_bot": bot,
        "telegram_bot_token": BOT_TOKEN,
        "telegram_webhook_secret": "hook-secret",
        "telegram_bot_username": "krynica_ai",
        "public_site_url": "https://krynica.essentis.xyz",
    }
    return make_client(StubClient(), **(defaults | overrides))


async def _send_inline(client, query: str, query_id: str = "iq-1"):
    return await client.post(
        "/api/telegram/webhook",
        headers={"X-Telegram-Bot-Api-Secret-Token": "hook-secret"},
        json={
            "update_id": 100,
            "inline_query": {
                "id": query_id,
                "from": {"id": 700101, "is_bot": False, "first_name": "Test"},
                "query": query,
                "offset": "",
            },
        },
    )


async def test_inline_matched_word_with_definition(make_client):
    bot = StubTelegramBot()
    client = _inline_client(make_client, bot)

    res = await _send_inline(client, "ровар")
    assert res.status_code == 200 and res.json() == {"ok": True}
    assert len(bot.inline_answers) == 1

    answer = bot.inline_answers[0]
    assert answer["inline_query_id"] == "iq-1"
    assert answer["cache_time"] == 300
    official, classical = answer["results"]

    assert official["type"] == "article"
    assert official["id"].startswith("official:")
    assert classical["id"].startswith("classical:")
    assert len(official["id"].encode("utf-8")) <= 64
    assert len(classical["id"].encode("utf-8")) <= 64

    assert official["title"] == "✓ ро́вар · Афіцыйны"
    assert classical["title"] == "✓ ро́вар · Клясычны"
    assert "Двухколавая" in official["description"]
    assert "Двухколавая" in classical["description"]

    expected_official_url = f"https://krynica.essentis.xyz/w/{quote('ровар')}?mode=official"
    expected_classical_url = f"https://krynica.essentis.xyz/w/{quote('ровар')}?mode=classical"
    assert official["url"] == expected_official_url
    assert classical["url"] == expected_classical_url

    off_content = official["input_message_content"]
    assert off_content["parse_mode"] == "HTML"
    assert off_content["message_text"] == (
        f'<b>ро́вар</b> — <a href="{expected_official_url}">Крыніца</a>'
    )
    assert off_content["link_preview_options"] == {
        "is_disabled": False,
        "url": expected_official_url,
        "prefer_large_media": True,
        "show_above_text": False,
    }

    cls_content = classical["input_message_content"]
    assert cls_content["link_preview_options"]["url"] == expected_classical_url
    assert cls_content["link_preview_options"]["prefer_large_media"] is True

    for mode, item in (("official", official), ("classical", classical)):
        button = item["reply_markup"]["inline_keyboard"][0][0]
        assert button["text"] == "Адкрыць у Telegram"
        assert button["url"].startswith("https://t.me/krynica_ai?startapp=")
        param = parse_qs(urlparse(button["url"]).query)["startapp"][0]
        decoded = base64.urlsafe_b64decode(param + "=" * (-len(param) % 4)).decode("utf-8")
        assert decoded == f"{mode}:ровар"


async def test_inline_omits_mini_app_button_when_bot_username_missing(make_client):
    bot = StubTelegramBot()
    client = _inline_client(make_client, bot, telegram_bot_username="")

    res = await _send_inline(client, "ровар", query_id="iq-nobot")
    assert res.status_code == 200
    for item in bot.inline_answers[0]["results"]:
        assert "reply_markup" not in item


async def test_inline_single_standard_word_cross_references_other(make_client):
    bot = StubTelegramBot()
    client = _inline_client(make_client, bot)

    # Official-only word: планета
    await _send_inline(client, "планета", query_id="iq-off")
    off_res, cls_res = bot.inline_answers[-1]["results"]
    assert off_res["title"].startswith("✓ ")
    assert off_res["input_message_content"]["message_text"].startswith("<b>плане́та</b> — ")
    assert cls_res["title"] == "✗ планета · Клясычны"
    assert cls_res["description"] == "Ёсць у афіцыйным правапісе"
    assert cls_res["input_message_content"]["message_text"].startswith("<b>планета</b> — ")

    # Classical-only word: сьнег
    await _send_inline(client, "сьнег", query_id="iq-cls")
    off_res2, cls_res2 = bot.inline_answers[-1]["results"]
    assert off_res2["title"] == "✗ сьнег · Афіцыйны"
    assert off_res2["description"] == "Ёсць у клясычным правапісе"
    assert off_res2["input_message_content"]["message_text"].startswith("<b>сьнег</b> — ")
    assert cls_res2["title"] == "✓ сьнег · Клясычны"
    assert cls_res2["input_message_content"]["message_text"].startswith("<b>сьнег</b> — ")


async def test_inline_unknown_word(make_client):
    bot = StubTelegramBot()
    client = _inline_client(make_client, bot)

    await _send_inline(client, "мейсца", query_id="iq-miss")
    off_res, cls_res = bot.inline_answers[0]["results"]
    assert off_res["title"] == "✗ мейсца · Афіцыйны"
    assert off_res["description"] == "Няма ў афіцыйным правапісе"
    assert off_res["input_message_content"]["message_text"] == (
        f'<b>мейсца</b> — <a href="https://krynica.essentis.xyz/w/{quote("мейсца")}?mode=official">Крыніца</a>'
    )

    assert cls_res["title"] == "✗ мейсца · Клясычны"
    assert cls_res["description"] == "Няма ў клясычным правапісе"
    assert cls_res["input_message_content"]["message_text"] == (
        f'<b>мейсца</b> — <a href="https://krynica.essentis.xyz/w/{quote("мейсца")}?mode=classical">Крыніца</a>'
    )


@pytest.mark.parametrize("bad_query", ["", "   ", "hello", "два словы", "<script>"])
async def test_inline_empty_or_invalid_returns_empty_results(make_client, bad_query):
    bot = StubTelegramBot()
    client = _inline_client(make_client, bot)

    res = await _send_inline(client, bad_query, query_id="iq-bad")
    assert res.status_code == 200
    assert bot.inline_answers == [
        {
            "bot_token": BOT_TOKEN,
            "inline_query_id": "iq-bad",
            "results": [],
            "cache_time": 60,
        }
    ]


async def test_inline_max_length_word_keeps_result_id_under_64_bytes(make_client):
    bot = StubTelegramBot()
    client = _inline_client(make_client, bot)

    long_word = "а" * 48
    res = await _send_inline(client, long_word, query_id="iq-long")
    assert res.status_code == 200
    for item in bot.inline_answers[0]["results"]:
        assert 1 <= len(item["id"].encode("utf-8")) <= 64
