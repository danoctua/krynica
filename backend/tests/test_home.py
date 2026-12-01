import asyncio
from datetime import date, timedelta

from app.services import home
from app.services.visitors import network, visitor


async def test_word_of_the_day_is_stable(client, db):
    first = await client.get("/api/word-of-day")
    assert first.status_code == 200, first.text
    body = first.json()
    assert body["day"] == home.today().isoformat()
    result = body["result"]
    assert result["official"]["status"] == "yes" and result["key"]
    assert first.headers["cache-control"] == "no-store"
    second = (await client.get("/api/word-of-day")).json()
    assert second["result"]["key"] == result["key"]
    assert await db.fetchval("SELECT count(*) FROM word_of_day") == 1


async def test_word_of_the_day_is_cached_until_midnight(make_client):
    client = make_client(http_cache_enabled=True)
    response = await client.get("/api/word-of-day")
    max_age = int(response.headers["cache-control"].rsplit("=", 1)[1])
    assert 0 < max_age <= 86401


async def test_concurrent_first_requests_agree(make_client, db):
    clients = [make_client() for _ in range(4)]
    responses = await asyncio.gather(*(c.get("/api/word-of-day") for c in clients))
    assert len({r.json()["result"]["key"] for r in responses}) == 1
    assert await db.fetchval("SELECT count(*) FROM word_of_day") == 1


async def test_recent_words_are_not_repeated(client, db):
    official = [
        r[0]
        for r in await db.fetch(
            "SELECT DISTINCT lemma_normalized FROM lemmas WHERE lang = 'be' AND in_official"
        )
    ]
    # Every candidate but one was the word of an earlier day this year.
    spare = (await client.get("/api/word-of-day")).json()["result"]["key"]
    await db.execute("TRUNCATE word_of_day")
    used = [key for key in official if key != spare]
    yesterday = home.today() - timedelta(days=1)
    for offset, key in enumerate(used):
        await db.execute(
            "INSERT INTO word_of_day (day, key) VALUES ($1, $2)",
            yesterday - timedelta(days=offset),
            key,
        )
    result = (await client.get("/api/word-of-day")).json()["result"]["key"]
    assert result == spare


async def test_a_removed_word_is_replaced(client, db):
    await db.execute("INSERT INTO word_of_day (day, key) VALUES ($1, 'нямаеттакога')", home.today())
    response = await client.get("/api/word-of-day")
    assert response.status_code == 200
    assert response.json()["result"]["key"] != "нямаеттакога"
    assert await db.fetchval("SELECT key FROM word_of_day") == response.json()["result"]["key"]


async def test_each_day_gets_its_own_row(database, db, make_client):
    client = make_client()
    async with client._transport.app.state.sessions() as session, session.begin():
        await home.word_of_day(session, date(2026, 1, 1))
        await home.word_of_day(session, date(2026, 1, 2))
    rows = await db.fetch("SELECT day, key FROM word_of_day ORDER BY day")
    assert [r["day"] for r in rows] == [date(2026, 1, 1), date(2026, 1, 2)]
    # The pick avoids the day before.
    assert rows[0]["key"] != rows[1]["key"]


def report(client, word):
    return client.post("/api/hits", json={"q": word})


async def popular(client):
    return (await client.get("/api/popular")).json()["words"]


async def test_searches_count_under_the_lemma(make_client, db):
    for n, word in enumerate(["роварамі", "ровар", "ровару"]):
        response = await report(make_client(ip=f"10.0.0.{n}"), word)
        assert response.status_code == 204
    rows = await db.fetch("SELECT key, lang FROM search_hits")
    assert {(r["key"], r["lang"]) for r in rows} == {("ровар", "be")}
    (word,) = await popular(make_client())
    assert word == {
        "lemma": "ро́вар",
        "key": "ровар",
        "lang": "be",
        "official": True,
        "classical": True,
    }


async def test_misses_and_junk_are_not_recorded(client, db):
    for word in ["мейсца", "жжжж", "hello", "", "a b c"]:
        assert (await report(client, word)).status_code == 204
    assert await db.fetchval("SELECT count(*) FROM search_hits") == 0


async def test_one_vote_per_visitor(make_client, db):
    client = make_client()
    for _ in range(5):
        await report(client, "ровар")
    await report(make_client(ip="10.0.0.2"), "ровар")
    assert await db.fetchval("SELECT count(*) FROM search_hits") == 2
    # Under three visitors the word is not listed.
    assert await popular(client) == []


async def test_russian_words_count_as_russian(make_client):
    for n in range(3):
        await report(make_client(ip=f"10.0.1.{n}"), "велосипеды")
    (word,) = await popular(make_client())
    assert word["lang"] == "ru" and word["key"] == "велосипед"
    assert word["official"] is False and word["classical"] is False


async def test_top_list_order_size_and_hidden_words(make_client, db):
    counts = {"ровар": 5, "снег": 4, "сьнег": 3, "планета": 3, "месца": 3, "рабіць": 3}
    for word, visitors in counts.items():
        for n in range(visitors):
            await report(make_client(ip=f"10.1.{n}.1"), word)
    words = [w["key"] for w in await popular(make_client())]
    assert words[:2] == ["ровар", "снег"] and len(words) == 5
    await db.execute("INSERT INTO hidden_words VALUES ('ровар', 'be')")
    assert "ровар" not in [w["key"] for w in await popular(make_client())]


async def test_only_the_last_week_counts(make_client, db):
    for n in range(3):
        await report(make_client(ip=f"10.2.{n}.1"), "ровар")
    await db.execute("UPDATE search_hits SET day = day - 7")
    assert await popular(make_client()) == []


async def test_reports_are_capped_per_hour(make_client, db):
    client = make_client(hits_per_hour=2)
    for word in ["ровар", "снег", "планета"]:
        await report(client, word)
    assert await db.fetchval("SELECT count(*) FROM search_hits") == 2


async def test_popular_is_cached_when_enabled(make_client):
    client = make_client(http_cache_enabled=True)
    assert (await client.get("/api/popular")).headers["cache-control"] == "public, max-age=600"


def test_visitor_identity():
    assert network("2001:db8::1") == network("2001:db8::ffff") == "2001:db8::/64"
    assert network("::ffff:1.2.3.4") == "1.2.3.4"
    assert network("not an ip") == "not an ip"
    assert visitor("1.2.3.4", "s", "a") != visitor("1.2.3.4", "s", "b")
    assert "1.2.3.4" not in visitor("1.2.3.4", "s", "a")
