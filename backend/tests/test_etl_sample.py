from etl.__main__ import SAMPLE_INPUTS
from etl.load import load


async def lemma(db, key, lang="be"):
    rows = await db.fetch(
        "SELECT * FROM lemmas WHERE lemma_normalized = $1 AND lang = $2", key, lang
    )
    assert rows, key
    return rows


async def test_wordform_resolves_to_lemma_in_both_standards(db):
    rows = await db.fetch(
        "SELECT l.lemma_normalized, l.in_official, l.in_classical FROM wordforms w "
        "JOIN lemmas l ON l.id = w.lemma_id WHERE w.form_normalized = 'роварамі'"
    )
    assert {tuple(r) for r in rows} == {("ровар", True, True)}


async def linked(db, official, classical) -> bool:
    return await db.fetchval(
        "SELECT count(*) > 0 FROM lemma_links k "
        "JOIN lemmas o ON o.id = k.official_lemma_id "
        "JOIN lemmas c ON c.id = k.classical_lemma_id "
        "WHERE o.lemma_normalized = $1 AND c.lemma_normalized = $2",
        official,
        classical,
    )


async def test_bridge(db):
    (snow,) = await lemma(db, "сьнег")
    assert snow["in_classical"] and not snow["in_official"]
    assert await linked(db, "снег", "сьнег")
    assert await linked(db, "планета", "плянэта")
    assert await linked(db, "веласіпед", "вэлясыпэд")
    # A lexical alternative offered by the converter is not an orthography pair.
    assert not await linked(db, "горад", "места")


async def test_russian_translation(db):
    rows = await db.fetch(
        "SELECT b.lemma_normalized FROM translations t "
        "JOIN lemmas r ON r.id = t.ru_lemma_id JOIN lemmas b ON b.id = t.be_lemma_id "
        "WHERE r.lemma_normalized = 'велосипед' ORDER BY t.rank"
    )
    assert [r[0] for r in rows] == ["веласіпед", "ровар"]


async def test_legacy_and_nonstandard(db):
    (old,) = await lemma(db, "аўдыёсістэма")
    assert old["official_legacy"] and not old["in_official"]
    # A nonstandard spelling resolves to the standard word and has no row of its own.
    for form in ("супермэн", "супермэнам"):
        rows = await db.fetch(
            "SELECT w.standard, l.lemma_normalized FROM wordforms w "
            "JOIN lemmas l ON l.id = w.lemma_id WHERE w.form_normalized = $1",
            form,
        )
        assert {tuple(r) for r in rows} == {("nonstandard", "супермен")}, form
    assert not await db.fetch("SELECT 1 FROM lemmas WHERE lemma_normalized = 'супермэн'")


async def test_gloss_and_sources(db):
    (row,) = await lemma(db, "ровар")
    assert '"gloss": "велосипед"' in row["sources_json"]
    assert '"gender": "m"' in row["sources_json"]
    assert "tarask2005" in row["sources_json"]
    assert await db.fetchval("SELECT count(*) FROM sources") >= 15


async def schema_objects(db):
    constraints = await db.fetch(
        "SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid) FROM pg_constraint "
        "WHERE connamespace = 'public'::regnamespace ORDER BY 1, 2"
    )
    indexes = await db.fetch(
        "SELECT tablename, indexname, indexdef FROM pg_indexes "
        "WHERE schemaname = 'public' ORDER BY 1, 2"
    )
    return [tuple(r) for r in constraints], [tuple(r) for r in indexes]


async def test_reload_keeps_schema_and_ai_cache(database, db):
    before = await schema_objects(db)
    version = await db.fetchval("SELECT value FROM dataset_meta WHERE key = 'version'")
    await db.execute(
        "INSERT INTO ai_cache VALUES ('тэст', 'v1', 'm', $1) ON CONFLICT DO NOTHING",
        '{"likely_origin": "unknown"}',
    )
    stats = await load(database, SAMPLE_INPUTS, sample=True)
    assert await schema_objects(db) == before
    assert stats["version"].endswith(".sample") and stats["version"] >= version
    assert await db.fetchval("SELECT count(*) FROM ai_cache WHERE normalized_word = 'тэст'") == 1
    # The sequence moved with the new table.
    new_id = await db.fetchval("SELECT nextval(pg_get_serial_sequence('lemmas', 'id'))")
    assert new_id > await db.fetchval("SELECT max(id) FROM lemmas")
    assert await db.fetchval("SELECT count(*) FROM pg_namespace WHERE nspname LIKE 'etl\\_%'") == 0
