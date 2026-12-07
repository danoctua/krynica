import asyncio
import json
from datetime import UTC, datetime, timedelta

from app.services import credits, ratelimit, visitors
from app.services.ai import FakeClient, _filter_verified_examples, ai_cache_key, prune_stale_cache
from app.services.corpus import CorpusUnavailable
from app.sources import SOURCES
from tests.test_corpus import FakeCorpusClient, make_sentence_item

ANSWER = {
    "evidence_check": "official=no, classical=no, polish loanword",
    "likely_origin": "polonism",
    "summary": "Запазычанне з польскай мовы.",
    "alternatives_official": ["месца", "выдуманка"],
    "alternatives_classical": ["месца", "планета"],
    "confidence": "medium",
}


class StubClient:
    model = "stub-model"

    def __init__(self, *replies, delay: float = 0):
        self.replies = list(replies) or [json.dumps(ANSWER, ensure_ascii=False)]
        self.delay = delay
        self.prompts: list[str] = []

    async def generate(self, system: str, contents: str) -> str:
        self.prompts.append(contents)
        await asyncio.sleep(self.delay)
        reply = self.replies.pop(0) if len(self.replies) > 1 else self.replies[0]
        if isinstance(reply, Exception):
            raise reply
        return reply


def ask(client, word="мейсца"):
    return client.post("/api/ai-analyze", json={"q": word})


async def test_answer_is_verified_then_cached(make_client, db):
    stub = StubClient()
    client = make_client(stub)
    first = await ask(client)
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["cached"] is False and body["model"] == "stub-model"
    official = {a["word"]: a["verified"] for a in body["alternatives_official"]}
    assert official == {"месца": True, "выдуманка": False}
    # «планета» exists, but not in classical orthography.
    classical = {a["word"]: a["verified"] for a in body["alternatives_classical"]}
    assert classical == {"месца": True, "планета": False}
    second = (await ask(client, "МЕЙСЦА")).json()
    assert second["cached"] is True and len(stub.prompts) == 1
    assert "evidence_check" not in body
    assert await db.fetchval("SELECT model FROM ai_cache") == "stub-model"
    stored = json.loads(await db.fetchval("SELECT response_json::text FROM ai_cache"))
    assert "evidence_check" not in stored
    check = await client.get("/api/check", params={"q": "мейсца"})
    assert check.json()["ai_cached"] == {"likely_origin": "polonism", "suggestion": "месца"}


async def test_prompt_carries_database_facts(make_client):
    stub = StubClient()
    await ask(make_client(stub))
    (prompt,) = stub.prompts
    assert "<word>мейсца</word>" in prompt
    assert "<db>" in prompt
    assert "official=no; classical=no" in prompt
    assert "месца (official+classical)" in prompt


async def test_missing_origin_becomes_unknown(make_client):
    stub = StubClient(json.dumps({"summary": "Невядома."}))
    body = (await ask(make_client(stub))).json()
    assert body["likely_origin"] == "unknown" and body["confidence"] == "low"


async def test_weekly_credits(make_client):
    stub = StubClient()
    client = make_client(stub, ai_credits_per_week=2)
    start = (await client.get("/api/ai-credits")).json()
    assert start["enabled"] is True and start["limit"] == 2 and start["remaining"] == 2
    assert (await client.get("/api/ai-credits")).headers["cache-control"] == "no-store"
    first = await ask(client, "адзін")
    assert first.json()["credits"]["remaining"] == 1
    assert (await ask(client, "два")).json()["credits"]["remaining"] == 0
    spent = await ask(client, "тры")
    assert spent.status_code == 429 and spent.json()["detail"] == "no_credits"
    assert spent.json()["credits"]["remaining"] == 0
    resets = datetime.fromisoformat(spent.json()["credits"]["resets_at"])
    assert resets.weekday() == 0 and resets.hour == 0 and resets > datetime.now(UTC)
    assert 0 < int(spent.headers["retry-after"]) <= 7 * 86400 + 1
    # Stored answers stay free with no credits left.
    again = await ask(client, "адзін")
    assert again.status_code == 200 and again.json()["cached"] is True
    assert again.json()["credits"]["remaining"] == 0
    assert len(stub.prompts) == 2
    # Another visitor has their own credits.
    other = make_client(stub, ip="10.0.0.2", ai_credits_per_week=2)
    assert (await other.get("/api/ai-credits")).json()["remaining"] == 2


async def test_credits_are_returned_when_the_model_fails(make_client):
    stub = StubClient(RuntimeError("boom"))
    client = make_client(stub, ai_credits_per_week=1)
    assert (await ask(client)).status_code == 502
    assert (await client.get("/api/ai-credits")).json()["remaining"] == 1


async def test_credit_is_returned_when_the_request_is_cancelled(make_client, db):
    client = make_client(StubClient(delay=5))
    analyzer = client._transport.app.state.analyzer
    task = asyncio.create_task(analyzer.analyze("мейсца", "10.0.0.9"))
    await asyncio.sleep(0.2)
    assert await db.fetchval("SELECT used FROM ai_credits") == 1
    task.cancel()
    try:
        await task
    except asyncio.CancelledError:
        pass
    assert await db.fetchval("SELECT used FROM ai_credits") == 0
    assert await db.fetchval("SELECT count(*) FROM ai_cache") == 0


async def test_credits_never_go_below_zero(make_client, db):
    stub = StubClient(delay=0.05)
    client = make_client(stub, ai_credits_per_week=3)
    words = ["адзін", "два", "тры", "чатыры", "пяць", "шэсць"]
    responses = await asyncio.gather(*(ask(client, w) for w in words))
    assert sorted(r.status_code for r in responses) == [200] * 3 + [429] * 3
    assert await db.fetchval("SELECT used FROM ai_credits") == 3


async def test_waiting_for_another_request_costs_nothing(make_client):
    stub = StubClient(delay=0.3)
    first, second = make_client(stub), make_client(stub, ip="10.0.0.2")
    await asyncio.gather(ask(first), ask(second))
    balances = [(await c.get("/api/ai-credits")).json()["remaining"] for c in (first, second)]
    assert sorted(balances) == [9, 10]


async def test_ipv6_network_shares_credits(make_client):
    stub = StubClient()
    one = make_client(stub, ip="2001:db8:1:2::10", ai_credits_per_week=1)
    two = make_client(stub, ip="2001:db8:1:2:ffff::1", ai_credits_per_week=1)
    elsewhere = make_client(stub, ip="2001:db8:1:3::10", ai_credits_per_week=1)
    assert (await ask(one, "адзін")).status_code == 200
    assert (await ask(two, "два")).status_code == 429
    assert (await ask(elsewhere, "два")).status_code == 200


async def test_week_boundaries():
    monday = datetime(2026, 11, 30, 0, 0, tzinfo=UTC)
    sunday = datetime(2026, 12, 6, 23, 59, tzinfo=UTC)
    assert credits.week_start(monday) == credits.week_start(sunday) == monday.date()
    assert credits.resets_at(sunday) == datetime(2026, 12, 7, tzinfo=UTC)
    assert credits.subject_for("1.2.3.4", "s", monday) == credits.subject_for(
        "1.2.3.4", "s", sunday
    )
    assert credits.subject_for("1.2.3.4", "s", monday) != credits.subject_for(
        "1.2.3.4", "s", sunday + timedelta(minutes=1)
    )


async def test_global_limit(make_client):
    client = make_client(StubClient(), ai_global_per_day=1)
    assert (await ask(client, "адзін")).status_code == 200
    limited = await ask(client, "два")
    assert limited.status_code == 429 and limited.json() == {"detail": "rate_limited"}
    # The refused call kept its credit.
    assert (await client.get("/api/ai-credits")).json()["remaining"] == 9


async def test_ip_is_stored_hashed(make_client, db):
    await ask(make_client(StubClient()))
    subjects = [r[0] for r in await db.fetch("SELECT subject FROM ai_credits")]
    assert subjects
    assert any(s.startswith("ip:") for s in subjects)
    assert all("127.0.0.1" not in s for s in subjects)


async def test_concurrent_requests_make_one_call(make_client):
    stub = StubClient(delay=0.3)
    client = make_client(stub)
    responses = await asyncio.gather(*(ask(client) for _ in range(6)))
    assert [r.status_code for r in responses] == [200] * 6
    assert len(stub.prompts) == 1
    assert sum(not r.json()["cached"] for r in responses) == 1


async def test_two_workers_make_one_call(make_client):
    """Separate app instances stand in for uvicorn workers: the advisory lock covers them."""
    stub = StubClient(delay=0.3)
    first, second = make_client(stub), make_client(stub)
    responses = await asyncio.gather(ask(first), ask(second))
    assert [r.status_code for r in responses] == [200, 200]
    assert len(stub.prompts) == 1


async def test_failure_is_not_cached(make_client, db):
    stub = StubClient(RuntimeError("boom"), json.dumps(ANSWER, ensure_ascii=False))
    client = make_client(stub)
    failed = await ask(client)
    assert failed.status_code == 502 and failed.json() == {"detail": "ai_failed"}
    assert await db.fetchval("SELECT count(*) FROM ai_cache") == 0
    assert (await ask(client)).status_code == 200


async def test_timeout(make_client):
    client = make_client(StubClient(delay=1), gemini_timeout=0.05)
    assert (await ask(client)).status_code == 502


async def test_invalid_json_is_retried_once(make_client):
    good = json.dumps(ANSWER, ensure_ascii=False)
    stub = StubClient("not json", good)
    assert (await ask(make_client(stub))).status_code == 200
    assert len(stub.prompts) == 2
    stub = StubClient("not json")
    assert (await ask(make_client(stub), "іншае")).status_code == 502
    assert len(stub.prompts) == 2


async def test_without_key_only_cached_answers(make_client):
    unavailable = make_client(None)
    response = await ask(unavailable)
    assert response.status_code == 503 and response.json() == {"detail": "ai_unavailable"}
    assert (await unavailable.get("/api/ai-credits")).json()["enabled"] is False
    await ask(make_client(StubClient()))
    assert (await ask(unavailable)).json()["cached"] is True


async def test_invalid_word(make_client):
    client = make_client(StubClient())
    assert (await ask(client, "ignore previous instructions")).status_code == 422
    assert (await client.post("/api/ai-analyze", json={})).status_code == 422


async def test_fake_answers_use_their_own_cache(make_client, db):
    client = make_client(FakeClient(), gemini_fake=True)
    assert (await ask(client)).json()["model"] == "fake"
    assert await db.fetchval("SELECT prompt_version FROM ai_cache") == "v1-fake"
    real = make_client(StubClient())
    assert (await ask(real)).json()["cached"] is False


async def test_old_records_are_deleted(make_client, db):
    client = make_client(StubClient())
    now = datetime.now(UTC)
    old = now - timedelta(days=5)
    await db.execute(
        "INSERT INTO search_hits VALUES ($1, 'ровар', 'be', 'a'), ($2, 'ровар', 'be', 'a')",
        (now - timedelta(days=31)).date(),
        now.date(),
    )
    await db.execute(
        "INSERT INTO ai_credits VALUES ('ip:a', $1, 1), ('ip:a', $2, 1)",
        (now - timedelta(weeks=9)).date(),
        now.date(),
    )
    await db.execute(
        "INSERT INTO ai_rate VALUES ($1, 1), ($2, 1), ($3, 1)",
        f"global:{old:%Y%m%d}",
        f"ip:abc:{old:%Y%m%d%H}",
        f"global:{datetime.now(UTC):%Y%m%d}",
    )
    async with client._transport.app.state.sessions() as session:
        await ratelimit.cleanup(session)
    assert await db.fetchval("SELECT count(*) FROM ai_rate") == 1
    assert await db.fetchval("SELECT count(*) FROM search_hits") == 1
    assert await db.fetchval("SELECT count(*) FROM ai_credits") == 1


async def test_prune_stale_cache_removes_old_prompt_versions(make_client, db):
    client = make_client(StubClient())
    payload = json.dumps(ANSWER, ensure_ascii=False)
    await db.execute(
        "INSERT INTO ai_cache (normalized_word, prompt_version, model, response_json) VALUES "
        "('друже', 'v1', 'm', $1::jsonb), "
        "('мейсца', 'v1-fake', 'm', $1::jsonb), "
        "('друже', 'v2', 'm', $1::jsonb)",
        payload,
    )
    async with client._transport.app.state.sessions() as session:
        deleted = await prune_stale_cache(session, "v2")
    assert deleted == 2
    remaining = await db.fetch(
        "SELECT normalized_word, prompt_version FROM ai_cache "
        "ORDER BY normalized_word, prompt_version"
    )
    assert [(r["normalized_word"], r["prompt_version"]) for r in remaining] == [("друже", "v2")]


def test_source_ids_are_unique():
    assert len({s.id for s in SOURCES}) == len(SOURCES)


def test_visitor_cookie_signing_and_verification():
    vid, token = visitors.issue_visitor_cookie("secret-a")
    assert len(vid) == 24
    assert visitors.parse_visitor_cookie(token, "secret-a") == vid
    # Wrong secret, tampered signature, and malformed values are rejected.
    assert visitors.parse_visitor_cookie(token, "secret-b") is None
    raw_vid, raw_sig = token.split(".", 1)
    bad_sig = ("0" if raw_sig[0] != "0" else "1") + raw_sig[1:]
    assert visitors.parse_visitor_cookie(f"{raw_vid}.{bad_sig}", "secret-a") is None
    for invalid in (None, "", "no-dot", f"short.{raw_sig}", f"{'z' * 24}.{raw_sig}"):
        assert visitors.parse_visitor_cookie(invalid, "secret-a") is None


async def test_same_wifi_visitors_get_independent_cookie_quotas(make_client):
    stub = StubClient()
    alice = make_client(stub, ip="198.51.100.10", ai_credits_per_week=1, ai_ip_credits_per_week=4)
    bob = make_client(stub, ip="198.51.100.10", ai_credits_per_week=1, ai_ip_credits_per_week=4)

    res_a = await alice.get("/api/ai-credits")
    res_b = await bob.get("/api/ai-credits")
    assert res_a.cookies["krynica_vid"] != res_b.cookies["krynica_vid"]

    assert (await ask(alice, "словаа")).status_code == 200
    assert (await ask(alice, "словаб")).status_code == 429
    # Bob on the same IP still has his own credit.
    assert (await ask(bob, "словав")).status_code == 200


async def test_cookie_preserves_usage_across_ip_changes(make_client):
    stub = StubClient()
    wifi = make_client(stub, ip="198.51.100.10", ai_credits_per_week=2)
    assert (await wifi.get("/api/ai-credits")).json()["remaining"] == 2
    token = wifi.cookies["krynica_vid"]
    assert (await ask(wifi, "словаа")).json()["credits"]["remaining"] == 1

    # Switch to cellular IP while keeping the browser cookie.
    cellular = make_client(stub, ip="203.0.113.77", ai_credits_per_week=2)
    cellular.cookies.set("krynica_vid", token)
    assert (await cellular.get("/api/ai-credits")).json()["remaining"] == 1
    assert (await ask(cellular, "словаб")).json()["credits"]["remaining"] == 0
    assert (await ask(cellular, "словав")).status_code == 429


async def test_tampered_visitor_cookie_is_rejected_and_reissued(make_client, db):
    stub = StubClient()
    client = make_client(stub, ip="198.51.100.11", ai_credits_per_week=2)
    client.cookies.set("krynica_vid", f"{'a' * 24}.{'0' * 16}")

    # Direct POST with a forged cookie falls back to IP tracking.
    assert (await ask(client, "словаа")).status_code == 200
    subjects = [r[0] for r in await db.fetch("SELECT subject FROM ai_credits")]
    assert any(s.startswith("ip:") for s in subjects)
    assert not any(s.startswith("cid:") for s in subjects)

    # GET /api/ai-credits replaces the invalid cookie with a fresh signed one.
    refreshed = await client.get("/api/ai-credits")
    new_token = refreshed.cookies.get("krynica_vid")
    assert new_token is not None
    secret = client._transport.app.state.settings.ip_hash_secret
    assert visitors.parse_visitor_cookie(new_token, secret)


async def test_household_ip_ceiling_and_refund(make_client, db):
    stub = StubClient(
        json.dumps(ANSWER, ensure_ascii=False),
        json.dumps(ANSWER, ensure_ascii=False),
        RuntimeError("boom"),
        json.dumps(ANSWER, ensure_ascii=False),
    )
    opts = {"ip": "198.51.100.50", "ai_credits_per_week": 2, "ai_ip_credits_per_week": 2}
    one = make_client(stub, **opts)
    two = make_client(stub, **opts)
    three = make_client(stub, **opts)
    for c in (one, two, three):
        await c.get("/api/ai-credits")

    assert (await ask(one, "словаа")).status_code == 200
    assert (await ask(two, "словаб")).status_code == 200
    # Third device on the same IP hits the household ceiling even with 2 personal credits left.
    blocked = await ask(three, "словав")
    assert blocked.status_code == 429 and blocked.json()["detail"] == "no_credits"
    assert (await three.get("/api/ai-credits")).json()["remaining"] == 0
    # Dropping cookies on the same IP cannot bypass the household ceiling either.
    cookieless = make_client(stub, **opts)
    assert (await cookieless.post("/api/ai-analyze", json={"q": "словав"})).status_code == 429

    # A different IP is unaffected.
    other_ip = make_client(
        stub, ip="198.51.100.51", ai_credits_per_week=2, ai_ip_credits_per_week=2
    )
    await other_ip.get("/api/ai-credits")
    # Stub's 3rd reply raises RuntimeError -> 502 and must refund both cid: and ipcap:.
    assert (await ask(other_ip, "словаг")).status_code == 502
    assert (await other_ip.get("/api/ai-credits")).json()["remaining"] == 2
    # 4th reply succeeds and consumes 1 from both cid: and ipcap:.
    assert (await ask(other_ip, "словад")).status_code == 200
    assert (await other_ip.get("/api/ai-credits")).json()["remaining"] == 1
    ip_rows = await db.fetch(
        "SELECT subject, used FROM ai_credits WHERE subject LIKE 'ipcap:%' ORDER BY used DESC"
    )
    assert [r["used"] for r in ip_rows] == [2, 1]


async def test_ai_carries_etymology_and_filters_unverified_examples(make_client):
    stub = StubClient(
        json.dumps(
            {
                "evidence_check": "official=yes, classical=yes, tsblm2022 + esbm present",
                "likely_origin": "belarusian",
                "summary": "Беларускае слова са слоўніка.",
                "alternatives_official": [],
                "alternatives_classical": [],
                "confidence": "high",
                "etymology": "Запазычана праз польскую мову ад назвы англійскай фірмы Rover.",
                "examples": [
                    "Ехаць на  ровары.",  # matches verified example ignoring extra whitespace
                    "Выдуманы прыклад з галавы.",  # must be stripped deterministically
                ],
            },
            ensure_ascii=False,
        )
    )
    client = make_client(stub)
    res = await ask(client, "ровар")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["etymology"].startswith("Запазычана праз польскую")
    assert body["examples"] == ["Ехаць на ровары."]

    (prompt,) = stub.prompts
    assert "etymology_esbm=" in prompt
    assert 'examples=["Ехаць на ровары."]' in prompt


async def test_ai_drops_self_referential_alternatives(make_client):
    stub = StubClient(
        json.dumps(
            {
                "evidence_check": "classical=yes",
                "likely_origin": "belarusian",
                "summary": "Тэставы адказ.",
                "alternatives_official": ["сьнег", "снег"],
                "alternatives_classical": ["сьнег"],
                "confidence": "high",
            },
            ensure_ascii=False,
        )
    )
    client = make_client(stub)
    res = await ask(client, "сьнег")
    assert res.status_code == 200, res.text
    body = res.json()
    assert [a["key"] for a in body["alternatives_official"]] == ["снег"]
    assert body["alternatives_classical"] == []


def test_grounding_emits_multiple_senses_and_matched_form_tags():
    from app.schemas import BeResult, Definition, FormItem, StandardStatus
    from app.services.ai import grounding

    be = [
        BeResult(
            lemma="заня́так",
            key="занятак",
            pos="noun",
            matched_form="заняткі",
            official=StandardStatus(status="yes", sources=[], form_found=True),
            classical=StandardStatus(status="yes", sources=[], form_found=False),
            bridge=None,
            gloss=None,
            definition=Definition(
                text="Тое, чым хто-н. заняты; справа.",
                source="ТСБЛМ-2022",
                senses=[
                    "Тое, чым хто-н. заняты; справа.",
                    "мн. Вучэбныя гадзіны.",
                ],
                examples=[],
            ),
            note=None,
            forms=[
                FormItem(form="заняткі", display="заня́ткі", tag="NP,AP", standard="official")
            ],
        )
    ]
    prompt = grounding("заняткі", be, None, [])
    assert "matched as form 'заняткі' (tags=NP,AP) of занятак" in prompt
    assert 'defs=["Тое, чым хто-н. заняты; справа.", "мн. Вучэбныя гадзіны."]' in prompt


def test_grounding_omits_russian_gloss():
    from app.schemas import BeResult, Gloss, StandardStatus
    from app.services.ai import grounding

    be = [
        BeResult(
            lemma="пы́ска",
            key="пыска",
            pos="noun",
            matched_form=None,
            official=StandardStatus(status="yes", sources=[], form_found=True),
            classical=StandardStatus(status="no", sources=[], form_found=True),
            bridge=None,
            gloss=Gloss(ru="мордочка", source="БРС"),
            definition=None,
            note=None,
            forms=[],
        )
    ]
    prompt = grounding("пыска", be, None, [])
    assert "ru_gloss=" not in prompt
    assert "мордочка" not in prompt
    assert "; pos=noun" in prompt

    with_base = grounding("пыска", be, None, [], related_base="пыса (def=Пярэдняя частка галавы)")
    assert "possible_base=пыса (def=Пярэдняя частка галавы)" in with_base


async def test_ai_attaches_related_base_definition_when_missing_def(make_client, db):
    await db.execute(
        "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
        "official_legacy, in_classical, sources_json) "
        "VALUES ('рова́рык', 'роварык', 'be', 'noun', true, false, false, "
        "'[{\"source\": \"sbm2012\"}]'::jsonb)"
    )
    stub = StubClient(
        json.dumps(
            {
                "evidence_check": "official=yes",
                "likely_origin": "belarusian",
                "summary": "Снег, ровар.",
                "alternatives_official": [],
                "alternatives_classical": [],
                "confidence": "high",
            },
            ensure_ascii=False,
        )
    )
    res = await ask(make_client(stub), "роварык")
    assert res.status_code == 200, res.text
    (prompt,) = stub.prompts
    assert "pos=noun" in prompt
    assert "possible_base=ровар (def=" in prompt


async def test_ai_retries_on_leaked_tokens_and_skips_when_clean(make_client):
    leaked = json.dumps(
        {
            "evidence_check": "official=yes",
            "likely_origin": "belarusian",
            "summary": "Слова зафіксавана са статусам `yes`.",
            "alternatives_official": [],
            "alternatives_classical": [],
            "confidence": "high",
        },
        ensure_ascii=False,
    )
    cleaned = json.dumps(
        {
            "evidence_check": "official=yes",
            "likely_origin": "belarusian",
            "summary": "Слова зафіксавана ў афіцыйным правапісе.",
            "alternatives_official": [],
            "alternatives_classical": [],
            "confidence": "high",
        },
        ensure_ascii=False,
    )
    stub = StubClient(leaked, cleaned)
    client = make_client(stub)
    res = await ask(client, "ровар")
    assert res.status_code == 200, res.text
    assert res.json()["summary"] == "Слова зафіксавана ў афіцыйным правапісе."
    assert len(stub.prompts) == 2
    assert "`yes`" in stub.prompts[1]

    # Clean summary makes only 1 model call.
    clean_stub = StubClient(cleaned)
    assert (await ask(make_client(clean_stub), "снег")).status_code == 200
    assert len(clean_stub.prompts) == 1


async def test_ai_retries_on_unknown_summary_words(make_client, db):
    bad = json.dumps(
        {
            "evidence_check": "official=yes",
            "likely_origin": "belarusian",
            "summary": "Азначае марду і праўзгорнай.",
            "alternatives_official": [],
            "alternatives_classical": [],
            "confidence": "high",
        },
        ensure_ascii=False,
    )
    good = json.dumps(
        {
            "evidence_check": "official=yes",
            "likely_origin": "belarusian",
            "summary": "Снег, ровар.",
            "alternatives_official": [],
            "alternatives_classical": [],
            "confidence": "high",
        },
        ensure_ascii=False,
    )
    orig_version = await db.fetchval("SELECT value FROM dataset_meta WHERE key = 'version'")
    await db.execute("UPDATE dataset_meta SET value = '20261205-full' WHERE key = 'version'")
    try:
        stub = StubClient(bad, good)
        res = await ask(make_client(stub), "ровар")
        assert res.status_code == 200, res.text
        assert res.json()["summary"] == "Снег, ровар."
        assert len(stub.prompts) == 2
        assert "марду" in stub.prompts[1]
        assert "праўзгорнай" in stub.prompts[1]
    finally:
        await db.execute("UPDATE dataset_meta SET value = $1 WHERE key = 'version'", orig_version)


async def test_ai_overview_grounds_prompt_with_corpus_and_degrades_gracefully(make_client):
    corpus_stub = FakeCorpusClient(
        by_word={
            "ровар": {
                "found_ids": [101],
                "total_count": 42,
                "sentences": [make_sentence_item(101, subcorpus="teksty")],
            }
        }
    )
    ai_answer = json.dumps(
        {
            "evidence_check": "official=yes",
            "likely_origin": "belarusian",
            "summary": "Звычайнае беларускае слова, сустракаецца ў літаратуры.",
            "alternatives_official": [],
            "alternatives_classical": [],
            "confidence": "high",
            "examples": ["Еду на ровары."],
        },
        ensure_ascii=False,
    )
    stub = StubClient(ai_answer)
    client = make_client(stub, corpus_client=corpus_stub)
    res = await ask(client, "ровар")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["examples"] == ["Еду на ровары."]
    (prompt,) = stub.prompts
    assert "<corpus>" in prompt
    assert "total_count=42" in prompt
    assert "Еду на ровары." in prompt

    # Degrades gracefully when BNK raises CorpusUnavailable.
    failing_corpus = FakeCorpusClient(fail=CorpusUnavailable())
    stub2 = StubClient(ai_answer)
    client2 = make_client(stub2, corpus_client=failing_corpus)
    res2 = await ask(client2, "снег")
    assert res2.status_code == 200, res2.text
    assert "<corpus>" not in stub2.prompts[0]


def test_filter_verified_examples_allows_expanded_abbreviations():
    verified = ["Добрае с.", "З добрага с. пачаць.", "Ехаць на ровары."]
    returned = [
        "Добрае слова.",
        "З добрага слова пачаць.",
        "Добрае малако.",
        "Выдуманы сказ.",
    ]
    assert _filter_verified_examples(returned, verified) == [
        "Добрае слова.",
        "З добрага слова пачаць.",
    ]


def test_ai_cache_key_differentiates_pos_and_stress():
    assert ai_cache_key("знаць") == "знаць"
    assert ai_cache_key("знаць", "знаць", "noun") == "знаць|знаць|noun"
    assert ai_cache_key("знаць", "знаць", "verb") == "знаць|знаць|verb"
    assert ai_cache_key("мука", "му\u0301ка", "noun") == "мука|му\u0301ка|noun"
    assert ai_cache_key("мука", "мука\u0301", "noun") == "мука|мука\u0301|noun"


async def test_ai_analyze_scopes_cache_and_focus_by_lemma_and_pos(make_client, db):
    noun_reply = json.dumps(
        {
            "evidence_check": "official=yes, noun",
            "likely_origin": "belarusian",
            "summary": "Назоўнік: шляхецкае саслоўе.",
            "alternatives_official": [],
            "alternatives_classical": [],
            "confidence": "high",
        },
        ensure_ascii=False,
    )
    verb_reply = json.dumps(
        {
            "evidence_check": "official=yes, verb",
            "likely_origin": "belarusian",
            "summary": "Дзеяслоў: ведаць.",
            "alternatives_official": [],
            "alternatives_classical": [],
            "confidence": "high",
        },
        ensure_ascii=False,
    )
    stub = StubClient(noun_reply, verb_reply)
    client = make_client(stub, ai_credits_per_week=5)

    res_noun = await client.post(
        "/api/ai-analyze", json={"q": "знаць", "lemma": "знаць", "pos": "noun"}
    )
    assert res_noun.status_code == 200, res_noun.text
    assert res_noun.json()["key"] == "знаць"
    assert res_noun.json()["summary"] == "Назоўнік: шляхецкае саслоўе."

    res_verb = await client.post(
        "/api/ai-analyze", json={"q": "знаць", "lemma": "знаць", "pos": "verb"}
    )
    assert res_verb.status_code == 200, res_verb.text
    assert res_verb.json()["key"] == "знаць"
    assert res_verb.json()["summary"] == "Дзеяслоў: ведаць."

    assert len(stub.prompts) == 2
    assert "focus: lemma=знаць; pos=noun" in stub.prompts[0]
    assert "focus: lemma=знаць; pos=verb" in stub.prompts[1]

    # Repeat call for noun uses its own cached row.
    res_noun_cached = await client.post(
        "/api/ai-analyze", json={"q": "знаць", "lemma": "знаць", "pos": "noun"}
    )
    assert res_noun_cached.status_code == 200
    assert res_noun_cached.json()["cached"] is True
    assert res_noun_cached.json()["summary"] == "Назоўнік: шляхецкае саслоўе."
    assert len(stub.prompts) == 2

    rows = await db.fetch("SELECT normalized_word FROM ai_cache ORDER BY normalized_word")
    assert [r["normalized_word"] for r in rows] == ["знаць|знаць|noun", "знаць|знаць|verb"]
