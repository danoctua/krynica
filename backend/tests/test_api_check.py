import httpx
import pytest

from app.main import create_app
from tests.conftest import make_settings


async def check(client, q, **params):
    response = await client.get("/api/check", params={"q": q, **params})
    assert response.status_code == 200, response.text
    return response.json()


async def test_wordform(client):
    body = await check(client, "роварамі")
    (result,) = body["be"]
    assert result["lemma"] == "ро́вар"
    assert result["matched_form"] == "роварамі"
    assert result["official"]["status"] == "yes"
    assert result["classical"]["status"] == "yes"
    assert result["official"]["form_found"] and result["classical"]["form_found"]
    assert result["bridge"] is None
    assert result["gloss"] == {"ru": "велосипед", "source": "БРС"}
    (classical,) = result["classical"]["sources"]
    assert classical["id"] == "tarask2005" and classical["short"] == "Клясычны (2005)"
    assert classical["title"] == "Клясычны правапіс (слоўнік праверкі правапісу, 2005)"
    shorts = [s["short"] for s in result["official"]["sources"]]
    assert shorts[0] == "СБМ-2012" and len(shorts) == len(set(shorts))
    assert body["suggestions"] == [] and body["ai_cached"] is None
    assert body["dataset"].endswith(".sample")


async def test_classical_only_word_bridges_to_official(client):
    (result,) = (await check(client, "сьнег"))["be"]
    assert result["official"]["status"] == "no" and result["official"]["sources"] == []
    assert result["classical"]["status"] == "yes"
    assert result["bridge"] == {"to_standard": "official", "lemma": "сне́г", "key": "снег"}


async def test_g_with_upturn_bridges_to_official(client):
    response = await client.get("/api/check", params={"q": "ґанак"})
    (result,) = response.json()["be"]
    assert result["official"]["status"] == "no"
    assert result["bridge"] == {"to_standard": "official", "lemma": "га́нак", "key": "ганак"}


async def test_official_only_word_bridges_to_classical(client):
    (result,) = (await check(client, "планета"))["be"]
    assert result["classical"]["status"] == "no"
    assert result["bridge"] == {"to_standard": "classical", "lemma": "плянэта", "key": "плянэта"}


async def test_russian_word(client):
    body = await check(client, "велосипед")
    assert body["be"] == []
    ru = body["ru"]
    assert [t["key"] for t in ru["official"]] == ["веласіпед", "ровар"]
    assert ru["official"][0]["source"] == "РБС"
    classical = {t["key"]: t["derived"] for t in ru["classical"]}
    assert classical == {"вэлясыпэд": True, "ровар": False}


async def test_inflected_russian_word(client):
    assert (await check(client, "велосипеды"))["ru"]["key"] == "велосипед"


async def test_word_in_both_languages(client):
    body = await check(client, "снег")
    assert body["be"][0]["key"] == "снег"
    assert body["ru"]["official"][0]["key"] == "снег"


async def test_homonym_rows_are_one_card(client):
    assert len((await check(client, "дом"))["be"]) == 1


async def test_legacy(client):
    (result,) = (await check(client, "аўдыёсістэма"))["be"]
    assert result["official"]["status"] == "legacy"
    assert result["note"] == "add"


@pytest.mark.parametrize("typed", ["супермэн", "супермэнам"])
async def test_nonstandard_form(client, typed):
    (result,) = (await check(client, typed))["be"]
    assert result["key"] == "супермен" and result["matched_form"] == typed
    assert result["official"]["status"] == "nonstandard"
    (standard,) = (await check(client, "супермен"))["be"]
    assert standard["official"]["status"] == "yes"


@pytest.mark.parametrize("mode", ["all", "official", "classical"])
async def test_mode_never_hides_a_standard(client, mode):
    (result,) = (await check(client, "сьнег", mode=mode))["be"]
    assert result["official"]["status"] == "no"
    assert result["classical"]["status"] == "yes"


@pytest.mark.parametrize("typed,suggested", [("ровер", "ровар"), ("мейсца", "месца")])
async def test_suggestions(client, typed, suggested):
    body = await check(client, typed)
    assert body["be"] == [] and body["ru"] is None
    assert body["suggestions"][0]["key"] == suggested
    assert len(body["suggestions"]) <= 5


async def test_nothing_close(client):
    assert (await check(client, "жжжжжжж"))["suggestions"] == []


@pytest.mark.parametrize("typed", ["iнфармацыя", "ІНФАРМАЦЫЯ", "інфарма́цыя"])
async def test_forgiving_input(client, typed):
    assert (await check(client, typed))["be"][0]["key"] == "інфармацыя"


@pytest.mark.parametrize("typed", ["сям’я", "сямʼя", "сям'я"])
async def test_apostrophes(client, typed):
    assert (await check(client, typed))["be"][0]["key"] == "сям'я"


async def test_yo_fallback(client):
    assert (await check(client, "елка"))["be"][0]["key"] == "ёлка"
    result = (await check(client, "елкамі"))["be"][0]
    assert result["key"] == "ёлка" and result["matched_form"] == "елкамі"


@pytest.mark.parametrize("bad", ["", "abc", "<script>", "а" * 49, "два словы"])
async def test_invalid(client, bad):
    response = await client.get("/api/check", params={"q": bad})
    assert response.status_code == 422
    assert response.json() == {"detail": "invalid_word"}
    assert response.headers["cache-control"] == "no-store"


async def test_missing_query_and_bad_mode(client):
    assert (await client.get("/api/check")).status_code == 422
    assert (await client.get("/api/check?q=дом&mode=x")).status_code == 422


async def test_cached_ai_is_reported(make_client, db):
    client = make_client()
    await db.execute(
        "INSERT INTO ai_cache VALUES ('мейсца', 'v1', 'm', $1)",
        '{"likely_origin": "polonism", "summary": "с", '
        '"alternatives_official": ["няма такога", "месца"]}',
    )
    body = await check(client, "мейсца")
    assert body["ai_cached"] == {"likely_origin": "polonism", "suggestion": "месца"}


async def test_cache_headers_off(client):
    response = await client.get("/api/check", params={"q": "ровар"})
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["etag"]


async def test_cache_headers_on_and_etag(make_client):
    client = make_client(http_cache_enabled=True)
    response = await client.get("/api/check", params={"q": "ровар"})
    assert response.headers["cache-control"] == (
        "public, max-age=604800, stale-while-revalidate=86400"
    )
    etag = response.headers["etag"]
    again = await client.get("/api/check", params={"q": "ровар"}, headers={"If-None-Match": etag})
    assert again.status_code == 304 and again.content == b""
    assert again.headers["etag"] == etag
    other = await client.get("/api/check", params={"q": "ровар", "mode": "official"})
    assert other.headers["etag"] != etag
    # Health is never cached.
    assert (await client.get("/health")).headers["cache-control"] == "no-store"


async def test_health(client):
    response = await client.get("/health")
    assert response.json()["status"] == "ok"
    assert response.json()["dataset"].endswith(".sample")


async def test_health_without_database():
    app = create_app(make_settings("postgresql+asyncpg://127.0.0.1:1/none"), ai_client=None)
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.get("/health")).status_code == 503
        assert (await client.get("/api/check?q=дом")).status_code == 503
    await app.state.engine.dispose()


async def test_cors(client):
    response = await client.get("/api/check?q=дом", headers={"Origin": "http://localhost:3000"})
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"
    other = await client.get("/api/check?q=дом", headers={"Origin": "https://evil.example"})
    assert "access-control-allow-origin" not in other.headers


async def test_definition_and_source_urls(client):
    from app.services.lookup import source_url

    body = (await client.get("/api/check", params={"q": "ровар"})).json()
    first = body["be"][0]
    assert first["definition"]["source"] == "ТСБЛМ-2022"
    assert "Двухколавая" in first["definition"]["text"]
    assert first["definition"]["examples"] == ["Ехаць на ровары."]
    urls = {src["id"]: src["url"] for src in first["official"]["sources"]}
    assert all(urls.values())
    assert "verbum.by/tsbm?q=" in urls["tsbm1984"]
    assert "verbum.by/brs?q=" in urls["krapivabr2012"]
    assert "verbum.by/grammardb/" in urls["nazounik2008"]
    assert source_url("tsblm2022", "снег").startswith("https://verbum.by/tsblm2022/")
    assert source_url("rbs10", "жаба").startswith("https://verbum.by/rbs10/")


async def test_suggest_prefix(client):
    res = await client.get("/api/suggest", params={"q": "ров"})
    assert res.status_code == 200
    items = res.json()["items"]
    assert any(item["key"] == "ровар" and item["official"] for item in items)

    empty = await client.get("/api/suggest", params={"q": "abc"})
    assert empty.status_code == 200 and empty.json()["items"] == []


async def test_classical_lemma_also_resolves_official_wordform(client, db):
    official_id = await db.fetchval(
        "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
        "official_legacy, in_classical, sources_json) "
        "VALUES ('за́цемак', 'зацемак', 'be', 'noun', true, false, false, "
        "'[{\"source\": \"sbm2012\"}]'::jsonb) RETURNING id"
    )
    classical_id = await db.fetchval(
        "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
        "official_legacy, in_classical, sources_json) "
        "VALUES ('зацемкі', 'зацемкі', 'be', null, false, false, true, "
        "'[{\"source\": \"tarask2005\"}]'::jsonb) RETURNING id"
    )
    await db.execute(
        "INSERT INTO wordforms (form_normalized, lemma_id, standard, tag, form_display) VALUES "
        "('зацемак', $1, 'official', 'NS,AS', 'за́цемак'), "
        "('зацемкі', $1, 'official', 'NP,AP', 'за́цемкі'), "
        "('зацемкі', $2, 'classical', null, null)",
        official_id,
        classical_id,
    )

    body = await check(client, "зацемкі")
    assert [r["key"] for r in body["be"]] == ["зацемак", "зацемкі"]
    first, second = body["be"]
    assert first["matched_form"] == "зацемкі"
    assert first["official"]["status"] == "yes" and first["official"]["form_found"] is True
    assert first["forms"] == [
        {"form": "зацемак", "display": "за́цемак", "tag": "NS,AS", "standard": "official"},
        {"form": "зацемкі", "display": "за́цемкі", "tag": "NP,AP", "standard": "official"},
    ]
    assert second["matched_form"] is None
    assert second["classical"]["status"] == "yes" and second["official"]["status"] == "no"


async def test_classical_plural_lemma_stays_available_alongside_official_lemma(client, db):
    both_id = await db.fetchval(
        "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
        "official_legacy, in_classical, sources_json) "
        "VALUES ('заня́так', 'занятак', 'be', 'noun', true, false, true, "
        "'[{\"source\": \"sbm2012\"}, {\"source\": \"tarask2005\"}]'::jsonb) RETURNING id"
    )
    bare_id = await db.fetchval(
        "INSERT INTO lemmas (lemma_display, lemma_normalized, lang, pos, in_official, "
        "official_legacy, in_classical, sources_json) "
        "VALUES ('заняткі', 'заняткі', 'be', null, false, false, true, "
        "'[{\"source\": \"tarask2005\"}]'::jsonb) RETURNING id"
    )
    await db.execute(
        "INSERT INTO wordforms (form_normalized, lemma_id, standard, tag, form_display) VALUES "
        "('занятак', $1, 'official', 'NS,AS', 'заня́так'), "
        "('заняткі', $1, 'official', 'NP,AP', 'заня́ткі'), "
        "('заняткі', $2, 'classical', null, null)",
        both_id,
        bare_id,
    )

    body = await check(client, "заняткі")
    assert [r["key"] for r in body["be"]] == ["занятак", "заняткі"]
    first, second = body["be"]
    assert first["matched_form"] == "заняткі"
    assert first["official"]["status"] == "yes" and first["official"]["form_found"] is True
    assert second["matched_form"] is None
    assert second["classical"]["status"] == "yes" and second["official"]["status"] == "no"
