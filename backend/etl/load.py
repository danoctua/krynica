"""Bulk load into staging tables, then swap them in atomically (ARCHITECTURE §6).

The staging tables copy their columns, constraints and indexes from the live ones, so the
Alembic migration stays the single definition of the schema. `ai_cache` and `ai_rate` are
never touched.
"""

import json
import logging
import time
from collections.abc import Iterable, Iterator
from dataclasses import astuple
from datetime import UTC, datetime
from itertools import batched
from pathlib import Path

import asyncpg

from app import sources
from etl import fetch
from etl.bridge import run as bridge
from etl.parsers import (
    grammardb,
    tarask_wordlist,
    verbum_dsl,
    verbum_esbm,
    verbum_rbs10,
    verbum_tsblm,
    verbum_tsbm,
)
from etl.rows import Dataset

log = logging.getLogger("etl.load")

STAGING = "etl_staging"
OLD = "etl_old"
TABLES = ["sources", "lemmas", "wordforms", "lemma_links", "translations"]
STAGES = ["grammardb", "tarask", "verbum", "bridge"]
BATCH = 50_000
LOCK_ID = 0x6B72796E  # one ETL run at a time

COLUMNS = {
    "sources": ["id", "title", "short", "category", "license", "url"],
    "lemmas": [
        "id",
        "lemma_display",
        "lemma_normalized",
        "lang",
        "pos",
        "in_official",
        "official_legacy",
        "in_classical",
        "sources_json",
    ],
    "wordforms": ["form_normalized", "lemma_id", "standard", "tag", "form_display"],
    "lemma_links": ["official_lemma_id", "classical_lemma_id", "method"],
    "translations": ["ru_lemma_id", "be_lemma_id", "source_id", "rank"],
}


def asyncpg_dsn(database_url: str) -> str:
    return database_url.replace("postgresql+asyncpg://", "postgresql://", 1)


def dataset_version(sample: bool, stages: Iterable[str]) -> str:
    pins = fetch.load_config()["versions"]
    stamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    version = f"{stamp}.{pins['grammardb']}.{pins['tarask']}.{pins['verbum']}"
    if set(stages) != set(STAGES):
        version += ".partial"
    if sample:
        version += ".sample"
    return version


async def create_staging(conn: asyncpg.Connection) -> None:
    await conn.execute(f"DROP SCHEMA IF EXISTS {STAGING} CASCADE")
    await conn.execute(f"CREATE SCHEMA {STAGING}")
    for table in TABLES:
        await conn.execute(
            f"CREATE TABLE {STAGING}.{table} "
            f"(LIKE public.{table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS)"
        )
    # The copied default would still use the live table's sequence, so give staging its own.
    await conn.execute(f"CREATE SEQUENCE {STAGING}.lemmas_id_seq OWNED BY {STAGING}.lemmas.id")
    await conn.execute(
        f"ALTER TABLE {STAGING}.lemmas ALTER COLUMN id "
        f"SET DEFAULT nextval('{STAGING}.lemmas_id_seq')"
    )


async def copy(conn: asyncpg.Connection, table: str, records: Iterable[tuple]) -> int:
    total = 0
    for batch in batched(records, BATCH, strict=False):
        await conn.copy_records_to_table(
            table, schema_name=STAGING, columns=COLUMNS[table], records=batch
        )
        total += len(batch)
    return total


async def build_constraints(conn: asyncpg.Connection) -> None:
    await conn.execute("SET search_path = public")
    constraints, indexes = [], []
    for table in TABLES:
        rows = await conn.fetch(
            "SELECT conname, contype::text AS kind, pg_get_constraintdef(oid) AS def "
            "FROM pg_constraint WHERE conrelid = $1::regclass AND contype IN ('p','u','f')",
            f"public.{table}",
        )
        constraints += [(table, r["conname"], r["kind"], r["def"]) for r in rows]
        owned = [r["conname"] for r in rows]
        indexes += [
            r["indexdef"]
            for r in await conn.fetch(
                "SELECT indexdef FROM pg_indexes WHERE schemaname = 'public' "
                "AND tablename = $1 AND NOT indexname = ANY($2::text[])",
                table,
                owned,
            )
        ]
    # Unqualified names in the definitions now resolve to the staging tables.
    await conn.execute(f"SET search_path = {STAGING}, public")
    # Primary keys before foreign keys.
    for table, name, _, definition in sorted(constraints, key=lambda c: c[2] == "f"):
        started = time.monotonic()
        await conn.execute(f'ALTER TABLE {STAGING}.{table} ADD CONSTRAINT "{name}" {definition}')
        log.info("constraint %s (%.1fs)", name, time.monotonic() - started)
    for definition in indexes:
        started = time.monotonic()
        await conn.execute(definition.replace(" ON public.", f" ON {STAGING}.", 1))
        log.info("index %s (%.1fs)", definition.split()[2], time.monotonic() - started)
    await conn.execute("SET search_path = public")


async def swap(conn: asyncpg.Connection, version: str) -> None:
    async with conn.transaction():
        await conn.execute("SET LOCAL lock_timeout = '60s'")
        await conn.execute(f"DROP SCHEMA IF EXISTS {OLD} CASCADE")
        await conn.execute(f"CREATE SCHEMA {OLD}")
        for table in TABLES:
            await conn.execute(f"ALTER TABLE public.{table} SET SCHEMA {OLD}")
        for table in TABLES:
            await conn.execute(f"ALTER TABLE {STAGING}.{table} SET SCHEMA public")
        await conn.execute(
            "INSERT INTO public.dataset_meta (key, value) VALUES ('version', $1) "
            "ON CONFLICT (key) DO UPDATE SET value = excluded.value",
            version,
        )
        await conn.execute(f"DROP SCHEMA {OLD} CASCADE")
        await conn.execute(f"DROP SCHEMA {STAGING}")


def timed(label: str, started: float) -> float:
    now = time.monotonic()
    log.info("%s: %.1fs", label, now - started)
    return now


async def load(
    database_url: str, inputs: dict[str, Path], *, sample: bool, stages: list[str] = STAGES
) -> dict:
    began = mark = time.monotonic()
    conn = await asyncpg.connect(asyncpg_dsn(database_url), command_timeout=None)
    try:
        if not await conn.fetchval("SELECT pg_try_advisory_lock($1)", LOCK_ID):
            raise RuntimeError("another ETL run is in progress")
        await conn.execute("SET maintenance_work_mem = '512MB'")
        await create_staging(conn)
        await copy(conn, "sources", [astuple(s) for s in sources.SOURCES])

        data = Dataset()
        if "tarask" in stages:
            data.add_classical(tarask_wordlist.parse_file(inputs["tarask"]))
            mark = timed(f"classical word list ({len(data.classical)} lemmas)", mark)

        def wordforms() -> Iterator[tuple]:
            if "grammardb" in stages:
                for paradigm in grammardb.parse_dir(inputs["grammardb"]):
                    yield from data.add_paradigm(paradigm)
            yield from data.finish_classical()

        # Wordforms are streamed while lemma rows accumulate; foreign keys are added later.
        counts = {"wordforms": await copy(conn, "wordforms", dedupe_by_lemma(wordforms()))}
        mark = timed(f"wordforms ({counts['wordforms']})", mark)

        translations: list = []
        if "verbum" in stages:
            data.add_glosses(verbum_dsl.parse_file(inputs["brs"]))
            mark = timed(f"glosses ({data.stats['glosses']})", mark)
            if (tsblm := inputs.get("tsblm2022")) and tsblm.exists():
                data.add_definitions(verbum_tsblm.parse_file_full_entries(tsblm))
                mark = timed(f"definitions tsblm2022 ({data.stats['definitions_tsblm2022']})", mark)
            if (tsbm := inputs.get("tsbm1984")) and tsbm.exists():
                data.add_definitions(
                    verbum_tsbm.parse_file_full_entries(tsbm), source="tsbm1984"
                )
                mark = timed(f"definitions tsbm1984 ({data.stats['definitions_tsbm1984']})", mark)
            if (esbm := inputs.get("esbm")) and esbm.exists():
                data.add_etymologies(verbum_esbm.parse_file(esbm))
                mark = timed(f"etymologies ({data.stats['etymologies']})", mark)
            translations = data.add_translations(verbum_rbs10.parse_file(inputs["rbs10"]))
            mark = timed(f"translations ({len(translations)})", mark)

        links: list = []
        if "bridge" in stages:
            pairs = bridge.matching_pairs(data.official_keys(), data.classical.keys())
            links = data.link_rows(pairs)
            mark = timed(f"bridge ({len(links)} links)", mark)

        counts["lemmas"] = await copy(
            conn,
            "lemmas",
            (
                (
                    r.id,
                    r.display,
                    r.key,
                    r.lang,
                    r.pos,
                    r.in_official,
                    r.official_legacy,
                    r.in_classical,
                    json.dumps(r.sources_json(), ensure_ascii=False),
                )
                for r in data.lemmas
            ),
        )
        counts["lemma_links"] = await copy(conn, "lemma_links", links)
        counts["translations"] = await copy(conn, "translations", translations)
        if data.lemmas:
            await conn.execute(f"SELECT setval('{STAGING}.lemmas_id_seq', $1)", len(data.lemmas))
        mark = timed("copy rows", mark)

        await build_constraints(conn)
        for table in TABLES:
            await conn.execute(f"ANALYZE {STAGING}.{table}")
        mark = timed("constraints, indexes, analyze", mark)

        version = dataset_version(sample, stages)
        await swap(conn, version)
        timed("swap", mark)

        counts.update(
            lemmas_be=sum(r.lang == "be" for r in data.lemmas),
            lemmas_ru=sum(r.lang == "ru" for r in data.lemmas),
            lemmas_official=sum(r.in_official for r in data.lemmas),
            lemmas_legacy=sum(r.official_legacy for r in data.lemmas),
            lemmas_classical=sum(r.in_classical for r in data.lemmas),
            lemmas_both=sum(r.in_official and r.in_classical for r in data.lemmas),
        )
        for row in await conn.fetch(
            "SELECT standard, count(*) AS n FROM wordforms GROUP BY standard"
        ):
            counts[f"wordforms_{row['standard']}"] = row["n"]
        stats = {
            "version": version,
            "seconds": round(time.monotonic() - began, 1),
            "counts": counts,
            "skipped_and_matched": dict(data.stats),
        }
        log.info("done: %s", json.dumps(stats, ensure_ascii=False))
        return stats
    finally:
        await conn.close()


def dedupe_by_lemma(records: Iterator[tuple]) -> Iterator[tuple]:
    """Drop repeated (form, lemma, standard) rows. A lemma's rows always arrive together."""
    current, seen = None, set()
    for record in records:
        if record[1] != current:
            current, seen = record[1], set()
        identity = (record[0], record[2])
        if identity not in seen:
            seen.add(identity)
            yield record
