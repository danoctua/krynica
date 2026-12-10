import asyncio
from datetime import UTC, datetime, timedelta

from app.services.corpus import (
    DEFAULT_SUBCORPUSES,
    SUBCORPUS_KEY,
    CorpusUnavailable,
    build_search_params,
)


class FakeCorpusClient:
    def __init__(
        self,
        *,
        by_word: dict[str, dict] | None = None,
        fail: Exception | None = None,
        delay_by_word: dict[str, float] | None = None,
    ):
        self.by_word = by_word or {}
        self.fail = fail
        self.delay_by_word = delay_by_word or {}
        self.search_calls: list[dict] = []
        self.count_calls: list[dict] = []
        self.sentence_calls: list[tuple[dict, list[int]]] = []
        self.cluster_calls: list[dict] = []

    def _word_from_params(self, params: dict) -> str:
        return " ".join(w["word"] for w in params["chains"][0]["words"])

    async def _maybe_delay(self, word: str) -> None:
        delay = self.delay_by_word.get(word, 0.0)
        if delay > 0:
            await asyncio.sleep(delay)

    async def search(self, params: dict) -> dict:
        self.search_calls.append(params)
        if self.fail is not None:
            raise self.fail
        word = self._word_from_params(params)
        await self._maybe_delay(word)
        entry = self.by_word.get(word, {})
        ids = entry.get("found_ids", [])
        return {"foundIDs": ids, "hasMore": False}

    async def total_count(self, params: dict) -> int:
        self.count_calls.append(params)
        if self.fail is not None:
            raise self.fail
        word = self._word_from_params(params)
        await self._maybe_delay(word)
        entry = self.by_word.get(word, {})
        return entry.get("total_count", len(entry.get("found_ids", [])))

    async def sentences(self, params: dict, doc_ids: list[int]) -> list[dict]:
        self.sentence_calls.append((params, doc_ids))
        if self.fail is not None:
            raise self.fail
        word = self._word_from_params(params)
        await self._maybe_delay(word)
        entry = self.by_word.get(word, {})
        return entry.get("sentences", [])

    async def cluster(self, params_cluster: dict) -> list[dict]:
        self.cluster_calls.append(params_cluster)
        if self.fail is not None:
            raise self.fail
        word = params_cluster["word"]["word"]
        await self._maybe_delay(word)
        entry = self.by_word.get(word, {})
        return entry.get("clusters", [])


def make_sentence_item(
    doc_id: int,
    *,
    subcorpus: str = "teksty",
    author: str = "Янка Брыль",
    title: str = "Над фотаздымкам",
    year: str = "1997",
    genres: list[str] | None = None,
    source_link: str | None = None,
    words: list[dict] | None = None,
) -> dict:
    return {
        "docId": doc_id,
        "doc": {
            "subcorpus": subcorpus,
            "styleGenres": genres or ["мастацкі/апавяданне"],
            "subtexts": [
                {
                    "authors": [author] if author else [],
                    "title": f"{author}. {title}" if author else title,
                    "publicationTime": year,
                    "sourceLink": source_link,
                }
            ],
        },
        "text": [
            {
                "lang": "bel",
                "sentences": [
                    {
                        "words": words
                        or [
                            {"word": "Еду", "tail": " "},
                            {"word": "на", "tail": " "},
                            {"word": "ровары", "tail": ".", "requestedWord": True},
                        ]
                    }
                ],
            }
        ],
    }


def test_build_search_params_uses_null_grammar_and_string_seps():
    params = build_search_params("ровар")
    assert params["textStandard"]["subcorpuses"] == list(DEFAULT_SUBCORPUSES)
    assert params["chains"][0]["seps"] == ["", ""]
    word_req = params["chains"][0]["words"][0]
    assert word_req["mode"] == "EXACT"
    assert word_req["grammar"] is None


async def test_corpus_endpoint_parses_caches_and_highlights(make_client, db):
    fake = FakeCorpusClient(
        by_word={
            "ровар": {
                "found_ids": [101, 102],
                "total_count": 42,
                "sentences": [
                    make_sentence_item(101, subcorpus="teksty"),
                    {
                        **make_sentence_item(
                            103,
                            subcorpus="teksty",
                            author="Колас Якуб",
                            title="Могілкі",
                            words=[
                                {"word": "Пра", "tail": " "},
                                {"word": "ровар", "tail": ".", "requestedWord": True},
                            ],
                        ),
                        "doc": {
                            "subcorpus": "teksty",
                            "styleGenres": ["мастацкі/проза"],
                            "subtexts": [
                                {
                                    "authors": ["Колас Якуб"],
                                    "title": "Якуб Колас. Могілкі",
                                    "publicationTime": "2008",
                                }
                            ],
                        },
                    },
                    make_sentence_item(
                        102,
                        subcorpus="sajty",
                        author="",
                        title="Навіны",
                        year="2025",
                        genres=["публіцыстыка"],
                        source_link="https://example.by/news",
                        words=[
                            {"word": "Купілі", "tail": " "},
                            {"word": "новы", "tail": " "},
                            {"word": "ровар", "tail": "!", "requestedWord": True},
                        ],
                    ),
                ],
            }
        }
    )
    client = make_client(corpus_client=fake)

    res = await client.get("/api/corpus", params={"q": "Ровар"})
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["key"] == "ровар"
    assert body["query"] == "Ровар"
    assert body["total_count"] == 42
    assert body["cached"] is False
    assert [s["id"] for s in body["subcorpuses"]] == ["teksty", "sajty"]
    assert len(body["examples"]) == 3
    assert body["examples"][0]["tokens"] == [
        {"text": "Еду на ", "matched": False},
        {"text": "ровары", "matched": True},
        {"text": ".", "matched": False},
    ]
    assert body["examples"][0]["author"] == "Янка Брыль"
    assert body["examples"][0]["title"] == "Над фотаздымкам"
    assert body["examples"][1]["author"] == "Якуб Колас"
    assert body["examples"][1]["title"] == "Могілкі"
    assert body["examples"][2]["source_link"] == "https://example.by/news"
    assert "bnkorpus.info/korpus.html#search:" in body["deep_link"]
    assert len(fake.search_calls) == 1

    # Second call uses corpus_cache and does not hit FakeCorpusClient again.
    res2 = await client.get("/api/corpus", params={"q": "ровар"})
    assert res2.status_code == 200
    assert res2.json()["cached"] is True
    assert len(fake.search_calls) == 1

    row = await db.fetchrow(
        "SELECT found, expires_at - fetched_at AS ttl FROM corpus_cache "
        "WHERE normalized_word = 'ровар' AND subcorpuses_key = $1",
        SUBCORPUS_KEY,
    )
    assert row["found"] is True
    assert timedelta(days=29) <= row["ttl"] <= timedelta(days=31)


async def test_corpus_not_found_cached_with_shorter_ttl(make_client, db):
    fake = FakeCorpusClient(by_word={})
    client = make_client(corpus_client=fake)

    res = await client.get("/api/corpus", params={"q": "абвгд"})
    assert res.status_code == 200
    body = res.json()
    assert body["total_count"] == 0
    assert body["examples"] == []
    assert body["cached"] is False

    row = await db.fetchrow(
        "SELECT found, expires_at - fetched_at AS ttl FROM corpus_cache "
        "WHERE normalized_word = 'абвгд' AND subcorpuses_key = $1",
        SUBCORPUS_KEY,
    )
    assert row["found"] is False
    assert timedelta(days=6) <= row["ttl"] <= timedelta(days=8)

    # Served from cache on repeat.
    res2 = await client.get("/api/corpus", params={"q": "абвгд"})
    assert res2.json()["cached"] is True
    assert len(fake.search_calls) == 1


async def test_corpus_unavailable_returns_503_and_never_caches(make_client, db):
    fake = FakeCorpusClient(fail=CorpusUnavailable())
    client = make_client(corpus_client=fake)

    res = await client.get("/api/corpus", params={"q": "ровар"})
    assert res.status_code == 503
    assert res.json()["detail"] == "corpus_unavailable"
    assert res.headers["cache-control"] == "no-store"
    assert await db.fetchval("SELECT count(*) FROM corpus_cache") == 0


async def test_corpus_batch_deduplicates_and_uses_cache(make_client, db):
    fake = FakeCorpusClient(
        by_word={
            "ровар": {
                "found_ids": [101],
                "total_count": 4,
                "sentences": [make_sentence_item(101)],
                "clusters": [
                    {"wordsBefore": ["на"], "word": "ровары", "wordsAfter": [None], "count": 81}
                ],
            },
            "снег": {
                "found_ids": [202],
                "total_count": 10,
                "sentences": [
                    make_sentence_item(
                        202,
                        words=[
                            {"word": "Белы", "tail": " "},
                            {"word": "снег", "tail": ".", "requestedWord": True},
                        ],
                    )
                ],
                "clusters": [
                    {"wordsBefore": ["белы"], "word": "снег", "wordsAfter": [None], "count": 50}
                ],
            },
        }
    )
    client = make_client(corpus_client=fake)
    corpus_service = client._transport.app.state.corpus

    # Pre-seed expired row to verify expiry is ignored.
    await db.execute(
        "INSERT INTO corpus_cache "
        "(normalized_word, subcorpuses_key, found, response_json, expires_at) "
        "VALUES ('снег', $1, true, '{}'::jsonb, $2)",
        SUBCORPUS_KEY,
        datetime.now(UTC) - timedelta(hours=1),
    )

    out = await corpus_service.lookup_batch(
        ["Ровар", "ровар", "снег"], include_clusters=True
    )
    assert set(out.keys()) == {"ровар", "снег"}
    assert out["ровар"][1][0].phrase == "на ровары"
    assert len(fake.search_calls) == 2

    # Second batch call hits DB cache for both words.
    out2 = await corpus_service.lookup_batch(["ровар", "снег"], include_clusters=True)
    assert len(out2) == 2
    assert len(fake.search_calls) == 2


def test_build_search_params_supports_chains_and_all_forms_mode():
    params = build_search_params("браць удзел", mode="ALL_FORMS")
    chain = params["chains"][0]
    assert chain["seps"] == ["", "", ""]
    assert [w["word"] for w in chain["words"]] == ["браць", "удзел"]
    assert all(w["mode"] == "ALL_FORMS" and w["grammar"] is None for w in chain["words"])


async def test_corpus_lookup_queries_batch_caches_phrases_and_degrades_on_deadline(make_client):
    fake = FakeCorpusClient(
        by_word={
            "на ровар": {
                "found_ids": [101],
                "total_count": 33,
                "sentences": [make_sentence_item(101)],
            },
            "павольнае слова": {
                "found_ids": [202],
                "total_count": 5,
                "sentences": [make_sentence_item(202)],
            },
        },
        delay_by_word={"павольнае слова": 0.5},
    )
    client = make_client(corpus_client=fake)
    corpus_service = client._transport.app.state.corpus

    out = await corpus_service.lookup_queries_batch(
        [("на ровар", "ALL_FORMS"), ("павольнае слова", "ALL_FORMS")],
        include_clusters=True,
        deadline_seconds=0.05,
    )
    assert ("на ровар", "ALL_FORMS") in out
    assert ("павольнае слова", "ALL_FORMS") not in out
    assert out[("на ровар", "ALL_FORMS")][0].total_count == 33
    assert fake.cluster_calls == []

    # Cached phrase lookup serves immediately without calling FakeCorpusClient again.
    out_cached = await corpus_service.lookup_queries_batch(
        [("на ровар", "ALL_FORMS")], include_clusters=True
    )
    assert out_cached[("на ровар", "ALL_FORMS")][0].cached is True
    assert len(fake.search_calls) == 2  # initial fast + cancelled slow call
