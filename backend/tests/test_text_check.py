import json

from app.schemas import TextScanResponse, TextScanSummary, TextToken
from app.services.corpus import CorpusUnavailable
from app.services.text_check import (
    MAX_LONG_PROMPT_SENSES_CHARS,
    GeminiTextEdit,
    LocalWordEvidence,
    _deep_budgets,
    _fetch_local_evidence,
    _format_senses_block,
    _passes_be_orthography,
    build_diff_segments,
    scan_text,
    text_ai_cost,
    tokenize,
)
from tests.test_api_ai import StubClient
from tests.test_corpus import FakeCorpusClient, make_sentence_item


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


def test_text_ai_cost_scaling_simple_and_deep():
    assert text_ai_cost("ровар", "simple") == 1
    assert text_ai_cost("ровар", "deep") == 2
    assert text_ai_cost("а" * 250, "simple") == 2
    assert text_ai_cost("а" * 250, "deep") == 3
    assert text_ai_cost("а" * 450, "simple") == 3
    assert text_ai_cost("а" * 450, "deep") == 5


async def test_ai_check_text_deep_uses_bnk_and_charges_1_5x(make_client):
    kw_reply = json.dumps({"keywords": ["ровар"]}, ensure_ascii=False)
    edit_reply = json.dumps(
        {
            "corrected_text": "Еду на ровары!",
            "edits": [
                {
                    "original": "па ровару",
                    "replacement": "на ровары",
                    "category": "grammar",
                    "reason": "Натуральнае спалучэнне — «на ровары».",
                }
            ],
        },
        ensure_ascii=False,
    )
    stub = StubClient(kw_reply, edit_reply)
    corpus = FakeCorpusClient(
        by_word={
            "ровар": {
                "found_ids": [101],
                "total_count": 42,
                "sentences": [make_sentence_item(101)],
                "clusters": [
                    {"wordsBefore": ["на"], "word": "ровары", "wordsAfter": [None], "count": 81}
                ],
            }
        }
    )
    client = make_client(stub, corpus_client=corpus, ai_credits_per_week=4)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Еду па ровару!", "standard": "official", "mode": "deep"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["mode"] == "deep"
    assert body["corrected"] == "Еду на ровары!"
    assert body["credits"]["remaining"] == 2  # 4 - ceil(1 * 1.5) = 2
    assert len(body["corpus_queries"]) == 1
    assert body["corpus_queries"][0]["word"] == "ровар"
    assert body["corpus_queries"][0]["total_count"] == 42
    assert len(stub.prompts) == 2
    assert "<corpus>" in stub.prompts[1]
    assert "на ровары (81)" in stub.prompts[1]


async def test_ai_check_text_deep_refunds_credits_when_bnk_unavailable(make_client):
    kw_reply = json.dumps({"keywords": ["ровар"]}, ensure_ascii=False)
    stub = StubClient(kw_reply)
    failing_corpus = FakeCorpusClient(fail=CorpusUnavailable())
    client = make_client(stub, corpus_client=failing_corpus, ai_credits_per_week=3)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Еду па ровару!", "standard": "official", "mode": "deep"},
    )
    assert res.status_code == 503
    assert res.json()["detail"] == "corpus_unavailable"
    assert (await client.get("/api/ai-credits")).json()["remaining"] == 3


def test_deep_budgets_scale_with_statements():
    short_scan = TextScanResponse(
        text="Еду на ровары.",
        standard="official",
        tokens=[],
        summary=TextScanSummary(total_words=3, ok=3, flagged=0),
    )
    assert _deep_budgets("Еду на ровары.", short_scan) == (4, 8)

    long_text = ". ".join(f"Сказ нумар {i} пра новы ровар і прыгожы горад" for i in range(6)) + "."
    long_scan = TextScanResponse(
        text=long_text,
        standard="official",
        tokens=[],
        summary=TextScanSummary(total_words=48, ok=48, flagged=0),
    )
    max_suspects, max_queries = _deep_budgets(long_text, long_scan)
    assert max_suspects > 4
    assert max_queries == min(20, max_suspects * 2)


def test_passes_be_orthography():
    assert _passes_be_orthography("падкаст", "official") is True
    assert _passes_be_orthography("суперінтэлект", "official") is True
    assert _passes_be_orthography("гаґанаць", "classical") is True
    assert _passes_be_orthography("гаґанаць", "official") is False
    assert _passes_be_orthography("жизнь", "official") is False
    assert _passes_be_orthography("жюри", "official") is False
    assert _passes_be_orthography("река", "official") is False
    assert _passes_be_orthography("чёрны", "official") is False


async def test_ai_check_text_deep_accepts_verified_collocation_with_evidence(make_client, db):
    na_id = await db.fetchval(
        "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
        "official_legacy, in_classical, sources_json) "
        "VALUES ('на', 'на', 'be', 'prep', true, false, true, '[]'::jsonb) RETURNING id"
    )
    try:
        plan_reply = json.dumps(
            {
                "suspects": [
                    {
                        "original_span": "па ровару",
                        "lookup_query": "па ровар",
                        "issue_type": "collocation",
                        "candidates": ["на ровары"],
                    }
                ],
                "keywords": ["ровар"],
            },
            ensure_ascii=False,
        )
        edit_reply = json.dumps(
            {
                "corrected_text": "Еду на ровары!",
                "edits": [
                    {
                        "original": "па ровару",
                        "replacement": "на ровары",
                        "category": "collocation",
                        "reason": "Па-беларуску ўжываецца «на ровары».",
                        "suspect_index": 0,
                        "candidate_index": 0,
                    }
                ],
            },
            ensure_ascii=False,
        )
        stub = StubClient(plan_reply, edit_reply)
        corpus = FakeCorpusClient(
            by_word={
                "па ровар": {"found_ids": [], "total_count": 0, "sentences": []},
                "на ровар": {
                    "found_ids": [101],
                    "total_count": 81,
                    "sentences": [make_sentence_item(101)],
                },
                "ровар": {
                    "found_ids": [101],
                    "total_count": 42,
                    "sentences": [make_sentence_item(101)],
                    "clusters": [
                        {"wordsBefore": ["на"], "word": "ровары", "wordsAfter": [None], "count": 81}
                    ],
                },
            }
        )
        client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)

        res = await client.post(
            "/api/ai-check-text",
            json={"text": "Еду па ровару!", "standard": "official", "mode": "deep"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["corrected"] == "Еду на ровары!"
        changes = [s for s in body["segments"] if s["kind"] == "change"]
        assert len(changes) == 1
        assert changes[0]["category"] == "collocation"
        assert changes[0]["verified"] is True
        assert changes[0]["verified_by"] == "dictionary"
        assert changes[0]["evidence"]["total_count"] == 81
        assert "Еду на ровары." in changes[0]["evidence"]["example"]
        assert "<evidence>" in stub.prompts[1]
        assert "candidate [0]: «на ровары»" in stub.prompts[1]
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = $1", na_id)


async def test_ai_check_text_deep_accepts_corpus_verified_neologism(make_client):
    plan_reply = json.dumps(
        {
            "suspects": [
                {
                    "original_span": "ролік",
                    "lookup_query": "ролік",
                    "issue_type": "false_friend",
                    "candidates": ["падкаст"],
                }
            ],
            "keywords": [],
        },
        ensure_ascii=False,
    )
    edit_reply = json.dumps(
        {
            "corrected_text": "Слухаю падкаст.",
            "edits": [
                {
                    "original": "ролік",
                    "replacement": "падкаст",
                    "category": "usage",
                    "reason": "У гэтым кантэксце пасуе слова «падкаст».",
                    "suspect_index": 0,
                    "candidate_index": 0,
                }
            ],
        },
        ensure_ascii=False,
    )
    stub = StubClient(plan_reply, edit_reply)
    corpus = FakeCorpusClient(
        by_word={
            "ролік": {"found_ids": [], "total_count": 2, "sentences": []},
            "падкаст": {
                "found_ids": [301],
                "total_count": 12,
                "sentences": [
                    make_sentence_item(
                        301,
                        subcorpus="sajty",
                        words=[
                            {"word": "Слухаю", "tail": " "},
                            {"word": "цікавы", "tail": " "},
                            {"word": "падкаст", "tail": ".", "requestedWord": True},
                        ],
                    )
                ],
            },
        }
    )
    client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Слухаю ролік.", "standard": "official", "mode": "deep"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["corrected"] == "Слухаю падкаст."
    changes = [s for s in body["segments"] if s["kind"] == "change"]
    assert len(changes) == 1
    assert changes[0]["category"] == "usage"
    assert changes[0]["verified"] is True
    assert changes[0]["verified_by"] == "corpus"
    assert changes[0]["evidence"]["total_count"] == 12


async def test_ai_check_text_deep_discards_unverified_usage_edit(make_client):
    plan_reply = json.dumps({"suspects": [], "keywords": ["ровар"]}, ensure_ascii=False)
    edit_reply = json.dumps(
        {
            "corrected_text": "Еду на выдуманаеслова!",
            "edits": [
                {
                    "original": "ровары",
                    "replacement": "выдуманаеслова",
                    "category": "usage",
                    "reason": "Няіснае слова.",
                }
            ],
        },
        ensure_ascii=False,
    )
    stub = StubClient(plan_reply, edit_reply)
    corpus = FakeCorpusClient(
        by_word={
            "ровар": {
                "found_ids": [101],
                "total_count": 42,
                "sentences": [make_sentence_item(101)],
            }
        }
    )
    client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Еду на ровары!", "standard": "official", "mode": "deep"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["corrected"] == "Еду на ровары!"
    assert body["edits_count"] == 0
    assert all(s["kind"] == "equal" for s in body["segments"])


async def test_ai_check_text_reverts_unverified_edit_of_dictionary_ok_word(make_client):
    edit_reply = json.dumps(
        {
            "corrected_text": "Ровара неіснага!",
            "edits": [
                {
                    "original": "ровар",
                    "replacement": "неіснага",
                    "category": "grammar",
                    "reason": "Няслушная замена.",
                }
            ],
        },
        ensure_ascii=False,
    )
    stub = StubClient(edit_reply)
    client = make_client(stub, ai_credits_per_week=5)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Ровар!", "standard": "official", "mode": "simple"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["corrected"] == "Ровар!"
    assert body["edits_count"] == 0


async def test_ai_check_text_deep_reverts_zero_hit_collocation_phrase(make_client, db):
    ids = []
    for disp, norm in [("спіра́цца", "спірацца"), ("на", "на"), ("ве́ды", "веды")]:
        ids.append(
            await db.fetchval(
                "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
                "official_legacy, in_classical, sources_json) "
                "VALUES ($1, $2, 'be', 'verb', true, false, false, '[]'::jsonb) RETURNING id",
                disp,
                norm,
            )
        )
    try:
        plan_reply = json.dumps(
            {
                "suspects": [
                    {
                        "original_span": "палягаць на веды",
                        "lookup_query": "палягаць на веды",
                        "issue_type": "collocation",
                        "candidates": ["спірацца на веды"],
                    }
                ],
                "keywords": [],
            },
            ensure_ascii=False,
        )
        edit_reply = json.dumps(
            {
                "corrected_text": "Трэба спірацца на веды.",
                "edits": [
                    {
                        "original": "палягаць на веды",
                        "replacement": "спірацца на веды",
                        "category": "collocation",
                        "reason": "Падменены выраз.",
                    }
                ],
            },
            ensure_ascii=False,
        )
        stub = StubClient(plan_reply, edit_reply)
        corpus = FakeCorpusClient(
            by_word={
                "палягаць на веды": {"found_ids": [], "total_count": 0, "sentences": []},
                "спірацца на веды": {"found_ids": [], "total_count": 0, "sentences": []},
            }
        )
        client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)

        res = await client.post(
            "/api/ai-check-text",
            json={"text": "Трэба палягаць на веды.", "standard": "official", "mode": "deep"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["corrected"] == "Трэба палягаць на веды."
        assert body["edits_count"] == 0
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = ANY($1::int[])", ids)


async def test_ai_check_text_deep_annotates_all_unknown_words_with_bnk_count(make_client):
    plan_reply = json.dumps(
        {
            "suspects": [
                {
                    "original_span": "ровар",
                    "lookup_query": "ровар",
                    "issue_type": "phrasing",
                    "candidates": ["ровар"],
                }
            ],
            "keywords": ["ровар"],
        },
        ensure_ascii=False,
    )
    edit_reply = json.dumps(
        {
            "corrected_text": "Ровар месца!",
            "edits": [
                {
                    "original": "запрэчвае",
                    "replacement": "месца",
                    "category": "typo",
                    "reason": "Памылка друку.",
                }
            ],
        },
        ensure_ascii=False,
    )
    stub = StubClient(plan_reply, edit_reply)
    corpus = FakeCorpusClient(
        by_word={
            "ровар": {
                "found_ids": [101],
                "total_count": 42,
                "sentences": [make_sentence_item(101)],
            },
            "запрэчвае": {"found_ids": [], "total_count": 0, "sentences": []},
        }
    )
    client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Ровар запрэчвае!", "standard": "official", "mode": "deep"},
    )
    assert res.status_code == 200, res.text
    stage3_prompt = stub.prompts[1]
    assert "«запрэчвае»: unknown;" in stage3_prompt
    assert "bnk_count=0" in stage3_prompt
    # Self-identical suspect candidate (ровар -> ровар) is dropped from <evidence>.
    assert "<evidence>" not in stage3_prompt
    assert "Ровар месца!" == res.json()["corrected"]


async def test_ai_check_text_deep_protects_acronyms_and_attested_oov_and_avoids_dup_corpus(
    make_client,
):
    plan_reply = json.dumps(
        {
            "suspects": [
                {
                    "original_span": "ШІ",
                    "lookup_query": "ші",
                    "issue_type": "unknown_word",
                    "candidates": ["ровар"],
                },
                {
                    "original_span": "акаўнт",
                    "lookup_query": "акаўнт",
                    "issue_type": "unknown_word",
                    "candidates": ["ровар"],
                },
                {
                    "original_span": "па ровару",
                    "lookup_query": "па ровар",
                    "issue_type": "collocation",
                    "candidates": ["на ровары"],
                },
            ],
            "keywords": ["на ровар"],
        },
        ensure_ascii=False,
    )
    edit_reply = json.dumps(
        {
            "corrected_text": "Штучны ровар, на ровары!",
            "edits": [
                {
                    "original": "ШІ",
                    "replacement": "Штучны",
                    "category": "other",
                    "reason": "Расшыфроўка.",
                },
                {
                    "original": "акаўнт",
                    "replacement": "ровар",
                    "category": "usage",
                    "reason": "Пурызм.",
                },
                {
                    "original": "па ровару",
                    "replacement": "на ровары",
                    "category": "collocation",
                    "reason": "Натуральнае спалучэнне.",
                    "suspect_index": 0,
                    "candidate_index": 0,
                },
            ],
        },
        ensure_ascii=False,
    )
    stub = StubClient(plan_reply, edit_reply)
    corpus = FakeCorpusClient(
        by_word={
            "акаўнт": {
                "found_ids": [201],
                "total_count": 284,
                "sentences": [make_sentence_item(201, subcorpus="sajty")],
            },
            "па ровар": {"found_ids": [], "total_count": 0, "sentences": []},
            "на ровар": {
                "found_ids": [101],
                "total_count": 81,
                "sentences": [make_sentence_item(101)],
            },
        }
    )
    client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)

    res = await client.post(
        "/api/ai-check-text",
        json={"text": "ШІ акаўнт, па ровару!", "standard": "official", "mode": "deep"},
    )
    assert res.status_code == 200, res.text
    body = res.json()
    stage3_prompt = stub.prompts[1]
    assert "«ШІ»: unknown" not in stage3_prompt
    assert "«акаўнт»: unknown" not in stage3_prompt
    assert "<evidence>" in stage3_prompt
    assert "<corpus>" not in stage3_prompt
    assert body["corrected"] == "ШІ акаўнт, на ровары!"
    assert body["edits_count"] == 1


async def test_format_senses_block_includes_content_and_skips_homographs(make_client, db):
    client = make_client(StubClient())
    inserted_lemmas: list[int] = []
    try:
        rows = [
            (
                "зе́льц",
                "зельц",
                "noun",
                json.dumps(
                    [
                        {
                            "source": "tsblm2022",
                            "definition": "Каўбасны выраб з мяса і языкоў.",
                            "examples": ["Хатні з."],
                        },
                        {"source": "grammar", "gender": "m"},
                    ],
                    ensure_ascii=False,
                ),
            ),
            (
                "мо́ва",
                "мова",
                "noun",
                json.dumps(
                    [
                        {
                            "source": "tsblm2022",
                            "senses": ["Сродак зносін паміж людзьмі.", "Здольнасць гаварыць."],
                        },
                        {"source": "grammar", "gender": "f"},
                    ],
                    ensure_ascii=False,
                ),
            ),
            (
                "прайсці́",
                "прайсці",
                "verb",
                json.dumps(
                    [
                        {
                            "source": "tsblm2022",
                            "senses": ["Значэнне 1.", "Значэнне 2.", "Значэнне 3.", "Значэнне 4."],
                        }
                    ],
                    ensure_ascii=False,
                ),
            ),
            (
                "узя́ць",
                "узяць",
                "verb",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "гл. браць."}],
                    ensure_ascii=False,
                ),
            ),
            (
                "памі́ж",
                "паміж",
                "preposition",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Прыназоўнік прасторы."}],
                    ensure_ascii=False,
                ),
            ),
            (
                "Ме́нск",
                "менск",
                "proper",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Сталіца."}],
                    ensure_ascii=False,
                ),
            ),
            # Stress homographs must be excluded so a single-homograph definition isn't emitted.
            (
                "га́дзіна",
                "гадзіна",
                "noun",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Тое, што і гадзюка."}],
                    ensure_ascii=False,
                ),
            ),
            ("гадзі́на", "гадзіна", "noun", "[]"),
        ]
        for disp, norm, pos, sj in rows:
            lid = await db.fetchval(
                "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
                "official_legacy, in_classical, sources_json) "
                "VALUES ($1, $2, 'be', $3, true, false, false, $4::jsonb) RETURNING id",
                disp,
                norm,
                pos,
                sj,
            )
            inserted_lemmas.append(lid)
            if norm == "мова":
                await db.execute(
                    "INSERT INTO wordforms (form_normalized, lemma_id, standard) "
                    "VALUES ('мовай', $1, 'official')",
                    lid,
                )

        async with client._transport.app.state.sessions() as session:
            text = "зельц паміж Менск гадзіна прайсці узяць мовай"
            scan = await scan_text(session, text, "official")
            local_ev = await _fetch_local_evidence(
                session,
                ["зельц", "паміж", "менск", "гадзіна", "прайсці", "узяць", "мовай"],
                "official",
            )
            block = _format_senses_block(scan, local_ev)

        assert block is not None
        assert "«зельц» [м.р.]: Каўбасны выраб з мяса і языкоў. [прыкл.: Хатні з.]" in block
        assert "«мовай» (мова, ж.р.): Сродак зносін паміж людзьмі.; Здольнасць гаварыць." in block
        assert "«прайсці»: Значэнне 1.; Значэнне 2.; Значэнне 3. (і інш. знач.)" in block
        assert "«паміж»" not in block
        assert "«Менск»" not in block
        assert "«гадзіна»" not in block
        assert "«узяць»" not in block
        assert "гадзюка" not in block
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = ANY($1::int[])", inserted_lemmas)


async def test_ai_check_text_simple_catches_wrong_sense_with_senses_block(make_client, db):
    inserted_lemmas: list[int] = []
    try:
        rows = [
            (
                "зе́льц",
                "зельц",
                "noun",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Каўбасны выраб з мяса і языкоў."}],
                    ensure_ascii=False,
                ),
            ),
            (
                "мо́ва",
                "мова",
                "noun",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Сродак зносін паміж людзьмі."}],
                    ensure_ascii=False,
                ),
            ),
            (
                "язы́к",
                "язык",
                "noun",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Рухомы орган у ротавай поласці."}],
                    ensure_ascii=False,
                ),
            ),
            ("з", "з", "preposition", "[]"),
        ]
        for disp, norm, pos, sj in rows:
            lid = await db.fetchval(
                "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
                "official_legacy, in_classical, sources_json) "
                "VALUES ($1, $2, 'be', $3, true, false, false, $4::jsonb) RETURNING id",
                disp,
                norm,
                pos,
                sj,
            )
            inserted_lemmas.append(lid)
            if norm == "мова":
                await db.execute(
                    "INSERT INTO wordforms (form_normalized, lemma_id, standard) "
                    "VALUES ('мовай', $1, 'official')",
                    lid,
                )
            if norm == "язык":
                await db.execute(
                    "INSERT INTO wordforms (form_normalized, lemma_id, standard) "
                    "VALUES ('языком', $1, 'official')",
                    lid,
                )

        edit_reply = json.dumps(
            {
                "sense_checks": [
                    {"word": "зельц", "fits": True, "note": ""},
                    {
                        "word": "мовай",
                        "fits": False,
                        "note": "Means language, not anatomical tongue in food.",
                    },
                ],
                "edits": [
                    {
                        "original": "мовай",
                        "replacement": "языком",
                        "category": "usage",
                        "reason": "У кулінарным значэнні правільна «язык», а не «мова».",
                    }
                ],
                "corrected_text": "зельц з языком",
            },
            ensure_ascii=False,
        )
        stub = StubClient(edit_reply)
        client = make_client(stub, ai_credits_per_week=5)
        res = await client.post(
            "/api/ai-check-text",
            json={"text": "зельц з мовай", "standard": "official", "mode": "simple"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["corrected"] == "зельц з языком"
        changes = [s for s in body["segments"] if s["kind"] == "change"]
        assert len(changes) == 1
        assert changes[0]["category"] == "usage"
        assert changes[0]["verified"] is True
        assert changes[0]["verified_by"] == "dictionary"
        (sent_prompt,) = stub.prompts
        assert "<senses>" in sent_prompt
        assert "«мовай» (мова): Сродак зносін паміж людзьмі." in sent_prompt
        assert "«зельц»: Каўбасны выраб з мяса і языкоў." in sent_prompt

        # Unverified replacement of a dictionary-ok word is still reverted in simple mode.
        bad_reply = json.dumps(
            {
                "sense_checks": [],
                "edits": [
                    {
                        "original": "мовай",
                        "replacement": "няіснымсловам",
                        "category": "usage",
                        "reason": "Выдуманае слова.",
                    }
                ],
                "corrected_text": "зельц з няіснымсловам",
            },
            ensure_ascii=False,
        )
        bad_client = make_client(StubClient(bad_reply), ai_credits_per_week=5)
        bad_res = await bad_client.post(
            "/api/ai-check-text",
            json={"text": "зельц з мовай", "standard": "official", "mode": "simple"},
        )
        assert bad_res.status_code == 200, bad_res.text
        assert bad_res.json()["corrected"] == "зельц з мовай"
        assert bad_res.json()["edits_count"] == 0
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = ANY($1::int[])", inserted_lemmas)


async def test_ai_check_text_deep_keeps_wrong_sense_even_with_high_bnk_hits(make_client, db):
    inserted_lemmas: list[int] = []
    try:
        rows = [
            (
                "зе́льц",
                "зельц",
                "noun",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Каўбасны выраб з мяса і языкоў."}],
                    ensure_ascii=False,
                ),
            ),
            (
                "мо́ва",
                "мова",
                "noun",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Сродак зносін паміж людзьмі."}],
                    ensure_ascii=False,
                ),
            ),
            (
                "язы́к",
                "язык",
                "noun",
                json.dumps(
                    [{"source": "tsblm2022", "definition": "Рухомы орган у ротавай поласці."}],
                    ensure_ascii=False,
                ),
            ),
            ("з", "з", "preposition", "[]"),
        ]
        for disp, norm, pos, sj in rows:
            lid = await db.fetchval(
                "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
                "official_legacy, in_classical, sources_json) "
                "VALUES ($1, $2, 'be', $3, true, false, false, $4::jsonb) RETURNING id",
                disp,
                norm,
                pos,
                sj,
            )
            inserted_lemmas.append(lid)
            if norm == "мова":
                await db.execute(
                    "INSERT INTO wordforms (form_normalized, lemma_id, standard) "
                    "VALUES ('мовай', $1, 'official')",
                    lid,
                )
            if norm == "язык":
                await db.execute(
                    "INSERT INTO wordforms (form_normalized, lemma_id, standard) "
                    "VALUES ('языком', $1, 'official')",
                    lid,
                )

        plan_reply = json.dumps(
            {
                "sense_checks": [
                    {"word": "зельц", "fits": True, "note": ""},
                    {"word": "мовай", "fits": False, "note": "Wrong sense in food context."},
                ],
                "suspects": [
                    {
                        "original_span": "з мовай",
                        "lookup_query": "мова",
                        "issue_type": "wrong_sense",
                        "candidates": ["з языком"],
                    }
                ],
                "keywords": [],
            },
            ensure_ascii=False,
        )
        edit_reply = json.dumps(
            {
                "sense_checks": [
                    {"word": "зельц", "fits": True, "note": ""},
                    {"word": "мовай", "fits": False, "note": "Wrong sense in food context."},
                ],
                "edits": [
                    {
                        "original": "з мовай",
                        "replacement": "з языком",
                        "category": "usage",
                        "reason": "У гэтым кантэксце трэба «язык», а не «мова».",
                        "suspect_index": 0,
                        "candidate_index": 0,
                    }
                ],
                "corrected_text": "зельц з языком",
            },
            ensure_ascii=False,
        )
        stub = StubClient(plan_reply, edit_reply)
        corpus = FakeCorpusClient(
            by_word={
                "мова": {
                    "found_ids": [101],
                    "total_count": 4316,
                    "sentences": [make_sentence_item(101, subcorpus="teksty")],
                },
                "з язык": {"found_ids": [], "total_count": 0, "sentences": []},
            }
        )
        client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)

        res = await client.post(
            "/api/ai-check-text",
            json={"text": "зельц з мовай", "standard": "official", "mode": "deep"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["corrected"] == "зельц з языком"
        changes = [s for s in body["segments"] if s["kind"] == "change"]
        assert len(changes) == 1
        assert changes[0]["category"] == "usage"
        assert changes[0]["verified"] is True
        assert changes[0]["verified_by"] == "dictionary"
        # Stage 1 saw <senses>.
        assert "<senses>" in stub.prompts[0]
        # Stage 2 did NOT drop the wrong_sense suspect despite 4316 teksty hits on мова.
        assert "<evidence>" in stub.prompts[1]
        assert "candidate [0]: «з языком»" in stub.prompts[1]
        # Stage 3 omits redundant <senses> (Stage 1 already checked senses into <evidence>).
        assert "<senses>" not in stub.prompts[1]
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = ANY($1::int[])", inserted_lemmas)


def test_format_senses_block_prioritizes_nouns_and_compacts_long_texts():
    filler = [
        TextToken(text=f"прыслоўе{i}", is_word=True, key=f"прыслоўе{i}", status="ok")
        for i in range(18)
    ]
    tokens = [
        TextToken(text="дастаткова", is_word=True, key="дастаткова", status="ok"),
        TextToken(text="пачаў", is_word=True, key="пачаць", status="ok"),
        *filler,
        TextToken(text="зельц", is_word=True, key="зельц", status="ok"),
    ]
    scan = TextScanResponse(
        text="...",
        standard="official",
        tokens=tokens,
        summary=TextScanSummary(total_words=100, ok=100, flagged=0),
    )
    local_ev = {
        "дастаткова": LocalWordEvidence(
            word="дастаткова",
            in_standard=True,
            lemmas=["дастаткова"],
            senses=["У неабходнай колькасці." + " а" * 40],
            examples=["Дастаткова часу."],
            content_poses={"adverb"},
            distinct_non_proper_forms={("дастаткова", "adverb")},
            total_senses_count=1,
        ),
        "пачаць": LocalWordEvidence(
            word="пачаць",
            in_standard=True,
            lemmas=["пачаць"],
            senses=["Прыступіць да выканання чаго-н." + " б" * 40],
            examples=["Пачаць працу."],
            content_poses={"verb"},
            distinct_non_proper_forms={("пачаць", "verb")},
            total_senses_count=4,
        ),
        "зельц": LocalWordEvidence(
            word="зельц",
            in_standard=True,
            lemmas=["зельц"],
            senses=["Каўбасны выраб з мяса і языкоў."],
            examples=["Хатні з."],
            content_poses={"noun"},
            distinct_non_proper_forms={("зельц", "noun")},
            total_senses_count=1,
            genders={"m"},
        ),
    }
    for i in range(18):
        k = f"прыслоўе{i}"
        local_ev[k] = LocalWordEvidence(
            word=k,
            in_standard=True,
            lemmas=[k],
            senses=["Доўгае тлумачэнне прыслоўя для праверкі ліміту." + " в" * 30],
            examples=["Прыклад."],
            content_poses={"adverb"},
            distinct_non_proper_forms={(k, "adverb")},
            total_senses_count=1,
        )

    block = _format_senses_block(scan, local_ev)
    assert block is not None
    assert len(block) <= MAX_LONG_PROMPT_SENSES_CHARS
    assert "[прыкл.:" not in block
    assert "«зельц» [м.р.]: Каўбасны выраб з мяса і языкоў." in block


async def test_text_scan_flags_missing_and_misplaced_yo(client, db):
    inserted_lemmas: list[int] = []
    try:
        rows = [
            ("сё́ння", "сёння", "adverb"),
            ("жыццё́", "жыццё", "noun"),
            ("ле́с", "лес", "noun"),
            ("лё́с", "лёс", "noun"),
            ("ме́сца", "месца", "noun"),
            ("і", "і", "conjunction"),
        ]
        for disp, norm, pos in rows:
            lid = await db.fetchval(
                "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
                "official_legacy, in_classical, sources_json) "
                "VALUES ($1, $2, 'be', $3, true, false, false, '[]'::jsonb) RETURNING id",
                disp,
                norm,
                pos,
            )
            inserted_lemmas.append(lid)

        res = await client.post(
            "/api/text-scan",
            json={
                "text": "Сення жыцце і лес і лёс і мёсца",
                "standard": "official",
            },
        )
        assert res.status_code == 200, res.text
        toks = {t["text"]: t for t in res.json()["tokens"] if t["is_word"]}
        assert toks["Сення"]["status"] == "nonstandard"
        assert toks["Сення"]["note"] == "прапушчана літара «ё»"
        assert toks["Сення"]["suggestions"] == ["Сёння"]
        assert toks["жыцце"]["status"] == "nonstandard"
        assert toks["жыцце"]["note"] == "прапушчана літара «ё»"
        assert toks["жыцце"]["suggestions"] == ["жыццё"]
        assert toks["лес"]["status"] == "ok"
        assert toks["лёс"]["status"] == "ok"
        assert toks["мёсца"]["status"] == "nonstandard"
        assert toks["мёсца"]["note"] == "памылка з літарай «ё» / «е»"
        assert toks["мёсца"]["suggestions"] == ["месца"]
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = ANY($1::int[])", inserted_lemmas)


async def test_ai_check_text_uses_gemini_model_deep_only_in_deep_mode(make_client):
    class RecordingClient:
        model = "base-model"

        def __init__(self, replies):
            self.replies = list(replies)
            self.models: list[str | None] = []

        async def generate(self, system: str, contents: str) -> str:
            raise AssertionError("expected generate_structured")

        async def generate_structured(
            self,
            system: str,
            contents: str,
            *,
            response_schema=None,
            temperature: float = 0.0,
            max_output_tokens: int = 900,
            model: str | None = None,
        ) -> str:
            self.models.append(model)
            return self.replies.pop(0)

    simple_reply = json.dumps(
        {"corrected_text": "Ровар!", "edits": []}, ensure_ascii=False
    )
    plan_reply = json.dumps({"suspects": [], "keywords": ["ровар"]}, ensure_ascii=False)
    deep_reply = json.dumps(
        {"corrected_text": "Ровар!", "edits": []}, ensure_ascii=False
    )
    rec = RecordingClient([simple_reply, plan_reply, deep_reply])
    corpus = FakeCorpusClient(
        by_word={
            "ровар": {
                "found_ids": [101],
                "total_count": 42,
                "sentences": [make_sentence_item(101)],
            }
        }
    )
    client = make_client(
        rec,
        corpus_client=corpus,
        gemini_model="base-model",
        gemini_model_deep="deep-model",
        ai_credits_per_week=10,
    )

    r_simple = await client.post(
        "/api/ai-check-text",
        json={"text": "Ровар!", "standard": "official", "mode": "simple"},
    )
    assert r_simple.status_code == 200, r_simple.text
    r_deep = await client.post(
        "/api/ai-check-text",
        json={"text": "Ровар!", "standard": "official", "mode": "deep"},
    )
    assert r_deep.status_code == 200, r_deep.text
    assert rec.models == [None, "deep-model", "deep-model"]


async def test_ai_check_text_retries_when_edits_not_applied_to_corrected_text(make_client):
    drifted = json.dumps(
        {
            "corrected_text": "Мейсца і ровар!",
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
    fixed = json.dumps(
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
    stub = StubClient(drifted, fixed)
    client = make_client(stub, ai_credits_per_week=5)
    res = await client.post(
        "/api/ai-check-text",
        json={"text": "Мейсца і ровар!", "standard": "official", "mode": "simple"},
    )
    assert res.status_code == 200, res.text
    assert len(stub.prompts) == 2
    assert "<fix>" in stub.prompts[1]
    assert res.json()["corrected"] == "Месца і ровар!"


async def test_ai_check_text_deep_uses_exact_bnk_queries_for_government_case_collision(
    make_client, db
):
    inserted_ids: list[int] = []
    try:
        rows = [
            ("па", "па", "preposition", []),
            ("а́драс", "адрас", "noun", ["адрасу", "адрасе"]),
            ("піса́ць", "пісаць", "verb", ["пішу"]),
        ]
        for disp, norm, pos, forms in rows:
            lid = await db.fetchval(
                "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
                "official_legacy, in_classical, sources_json) "
                "VALUES ($1, $2, 'be', $3, true, false, false, '[]'::jsonb) RETURNING id",
                disp,
                norm,
                pos,
            )
            inserted_ids.append(lid)
            for form in forms:
                await db.execute(
                    "INSERT INTO wordforms (form_normalized, lemma_id, standard) "
                    "VALUES ($1, $2, 'official')",
                    form,
                    lid,
                )

        plan_reply = json.dumps(
            {
                "suspects": [
                    {
                        "original_span": "па адрасу",
                        "lookup_query": "па адрас",
                        "issue_type": "government",
                        "candidates": ["па адрасе"],
                    }
                ],
                "keywords": [],
            },
            ensure_ascii=False,
        )
        edit_reply = json.dumps(
            {
                "edits": [
                    {
                        "original": "па адрасу",
                        "replacement": "па адрасе",
                        "category": "collocation",
                        "reason": "Прыназоўнік «па» патрабуе меснага склону.",
                        "suspect_index": 0,
                        "candidate_index": 0,
                    }
                ],
                "corrected_text": "Пішу па адрасе",
            },
            ensure_ascii=False,
        )
        stub = StubClient(plan_reply, edit_reply)
        corpus = FakeCorpusClient(
            by_word={
                "па адрасу": {"found_ids": [], "total_count": 0, "sentences": []},
                "па адрасе": {
                    "found_ids": [501],
                    "total_count": 150,
                    "sentences": [make_sentence_item(501, subcorpus="teksty")],
                },
            }
        )
        client = make_client(stub, corpus_client=corpus, ai_credits_per_week=5)
        res = await client.post(
            "/api/ai-check-text",
            json={"text": "Пішу па адрасу", "standard": "official", "mode": "deep"},
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["corrected"] == "Пішу па адрасе"
        stage3_prompt = stub.prompts[1]
        assert "query=«па адрасу»; bnk_count=0" in stage3_prompt
        assert "candidate [0]: «па адрасе» (verified_by=dictionary; bnk_count=150)" in stage3_prompt
    finally:
        await db.execute("DELETE FROM lemmas WHERE id = ANY($1::int[])", inserted_ids)
