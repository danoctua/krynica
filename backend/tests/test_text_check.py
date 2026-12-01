import json

from app.services.text_check import GeminiTextEdit, build_diff_segments, tokenize
from tests.test_api_ai import StubClient


def test_tokenize_round_trip():
    sample = "Прывет, сьнег-белы! Сям’я і 123, ok?"
    pieces = tokenize(sample)
    assert "".join(p for p, _ in pieces) == sample
    words = [p for p, is_word in pieces if is_word]
    assert words == ["Прывет", "сьнег-белы", "Сям’я", "і"]


def test_build_diff_segments_keeps_unchanged_and_attaches_reason():
    orig = "Прывет! Сёння на ровары еду."
    corr = "Прывітанне! Сёння на ровары еду."
    edits = [
        GeminiTextEdit(
            original="Прывет",
            replacement="Прывітанне",
            category="russianism",
            reason="Беларускае вітанне замест русізма.",
        )
    ]
    segments = build_diff_segments(orig, corr, edits)
    changes = [s for s in segments if s.kind == "change"]
    assert len(changes) == 1
    assert changes[0].original == "Прывет"
    assert changes[0].replacement == "Прывітанне"
    assert changes[0].category == "russianism"
    assert changes[0].reason == "Беларускае вітанне замест русізма."
    assert "".join(s.replacement for s in segments) == corr


async def test_text_scan_classification(client):
    # "ровар" (both), "сьнег" (classical only), "велосипед" (russian), "мейсца" (unknown)
    res = await client.post(
        "/api/text-scan",
        json={"text": "ровар, сьнег, велосипед, мейсца!", "standard": "official"},
    )
    assert res.status_code == 200
    body = res.json()
    by_word = {tok["text"]: tok for tok in body["tokens"] if tok["is_word"]}
    assert by_word["ровар"]["status"] == "ok"
    assert by_word["сьнег"]["status"] == "wrong_standard"
    assert by_word["сьнег"]["suggestions"] == ["снег"]
    assert by_word["велосипед"]["status"] == "russian"
    assert "ровар" in by_word["велосипед"]["suggestions"]
    assert by_word["мейсца"]["status"] == "unknown"
    assert "месца" in by_word["мейсца"]["suggestions"]
    assert body["summary"] == {"total_words": 4, "ok": 1, "flagged": 3}

    # Too long (>1000 chars) rejected.
    too_long = await client.post(
        "/api/text-scan", json={"text": "а" * 1001, "standard": "official"}
    )
    assert too_long.status_code == 422


async def test_ai_check_text_credits_verification_and_no_cache(make_client, db):
    ai_reply = json.dumps(
        {
            "corrected_text": "Месца і ровар!",
            "edits": [
                {
                    "original": "Мейсца",
                    "replacement": "Месца",
                    "category": "polonism",
                    "reason": "Правільны варыянт — «месца».",
                }
            ],
        },
        ensure_ascii=False,
    )
    stub = StubClient(ai_reply)
    client = make_client(stub, ai_credits_per_week=1, ai_global_per_day=5)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Мейсца і ровар!", "standard": "official"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["corrected"] == "Месца і ровар!"
    assert body["edits_count"] == 1
    assert body["credits"]["remaining"] == 0
    changes = [s for s in body["segments"] if s["kind"] == "change"]
    assert len(changes) == 1
    assert changes[0]["category"] == "polonism"
    assert changes[0]["verified"] is True

    # Never persisted in ai_cache.
    assert await db.fetchval("SELECT count(*) FROM ai_cache") == 0

    # Second call hits NoCredits (429).
    second = await client.post(
        "/api/ai-check-text",
        json={"text": "Мейсца і ровар!", "standard": "official"},
    )
    assert second.status_code == 429 and second.json()["detail"] == "no_credits"
