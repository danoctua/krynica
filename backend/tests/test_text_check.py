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

    # Too long (>4096 chars) rejected.
    too_long = await client.post(
        "/api/text-scan", json={"text": "а" * 4097, "standard": "official"}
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
    (sent_prompt,) = stub.prompts
    assert "<db>" in sent_prompt and "<text>\nМейсца і ровар!\n</text>" in sent_prompt
    assert "«Мейсца»: unknown; note=няма ў слоўніках; suggestions=[месца]" in sent_prompt

    # Never persisted in ai_cache.
    assert await db.fetchval("SELECT count(*) FROM ai_cache") == 0

    # Second call hits NoCredits (429).
    second = await client.post(
        "/api/ai-check-text",
        json={"text": "Мейсца і ровар!", "standard": "official"},
    )
    assert second.status_code == 429 and second.json()["detail"] == "no_credits"


async def test_text_scan_short_u_rules(client, db):
    rows = [
        ("і", "і", True, True),
        ("яна́", "яна", True, True),
        ("ён", "ён", True, True),
        ("ужо́", "ужо", True, True),
        ("у́рна", "урна", True, True),
        ("Украі́на", "украіна", True, True),
    ]
    inserted_ids: list[int] = []
    for display, norm, off, cls in rows:
        row_id = await db.fetchval(
            "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
            "official_legacy, in_classical, sources_json) "
            "VALUES ($1, $2, 'be', 'noun', $3, false, $4, '[]'::jsonb) RETURNING id",
            display,
            norm,
            off,
            cls,
        )
        inserted_ids.append(row_id)

    try:
        # 1. Valid ў after vowel, invalid ў after consonant/comma/start, unconverted у after vowel
        res = await client.post(
            "/api/text-scan",
            json={
                "text": "Ўжо, ўжо! Яна ўжо, ён ўжо, яна ужо, ён ужо.",
                "standard": "official",
            },
        )
        assert res.status_code == 200
        toks = [t for t in res.json()["tokens"] if t["is_word"]]
        assert [(t["text"], t["status"], t["suggestions"]) for t in toks] == [
            ("Ўжо", "nonstandard", ["Ужо"]),  # sentence start -> У
            ("ўжо", "nonstandard", ["ужо"]),  # after comma -> у
            ("Яна", "ok", []),
            ("ўжо", "ok", []),  # after vowel яна -> ў
            ("ён", "ok", []),
            ("ўжо", "nonstandard", ["ужо"]),  # after consonant ён -> у
            ("яна", "ok", []),
            ("ужо", "nonstandard", ["ўжо"]),  # unconverted у after vowel -> ў
            ("ён", "ok", []),
            ("ужо", "ok", []),  # after consonant ён -> у
        ]

        # 2. Stressed initial у́ stays у after a vowel
        res_stress = await client.post(
            "/api/text-scan",
            json={"text": "Яна урна і яна ўрна.", "standard": "official"},
        )
        assert res_stress.status_code == 200
        toks_stress = [t for t in res_stress.json()["tokens"] if t["is_word"]]
        assert [(t["text"], t["status"], t["suggestions"]) for t in toks_stress] == [
            ("Яна", "ok", []),
            ("урна", "ok", []),
            ("і", "ok", []),
            ("яна", "ok", []),
            ("ўрна", "nonstandard", ["урна"]),
        ]

        # 3. Capitalized proper noun after vowel: Official keeps У, Classical keeps Ў
        res_off = await client.post(
            "/api/text-scan",
            json={"text": "Яна Украіна і яна Ўкраіна.", "standard": "official"},
        )
        toks_off = [t for t in res_off.json()["tokens"] if t["is_word"]]
        assert [(t["text"], t["status"], t["suggestions"]) for t in toks_off] == [
            ("Яна", "ok", []),
            ("Украіна", "ok", []),
            ("і", "ok", []),
            ("яна", "ok", []),
            ("Ўкраіна", "wrong_standard", ["Украіна"]),
        ]

        res_cls = await client.post(
            "/api/text-scan",
            json={"text": "Яна Ўкраіна і яна Украіна.", "standard": "classical"},
        )
        toks_cls = [t for t in res_cls.json()["tokens"] if t["is_word"]]
        assert [(t["text"], t["status"], t["suggestions"]) for t in toks_cls] == [
            ("Яна", "ok", []),
            ("Ўкраіна", "ok", []),
            ("і", "ok", []),
            ("яна", "ok", []),
            ("Украіна", "nonstandard", ["Ўкраіна"]),
        ]
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = ANY($1::int[])", inserted_ids)
