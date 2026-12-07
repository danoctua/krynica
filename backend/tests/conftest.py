import asyncio
import os
from pathlib import Path

import asyncpg
import httpx
import pytest
from alembic import command
from alembic.config import Config

from app.main import create_app
from app.settings import Settings
from etl.__main__ import SAMPLE_INPUTS
from etl.load import asyncpg_dsn, load

BACKEND = Path(__file__).resolve().parent.parent


def _require_env(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise RuntimeError(f"{name} must be set")
    return value


def migrate(url: str) -> None:
    config = Config(str(BACKEND / "alembic.ini"))
    config.set_main_option("script_location", str(BACKEND / "alembic"))
    config.set_main_option("sqlalchemy.url", url)
    config.attributes["configure_logger"] = False
    command.upgrade(config, "head")


@pytest.fixture(scope="session")
async def database() -> str:
    """A freshly migrated database holding the sample dataset."""
    test_database_url = _require_env("TEST_DATABASE_URL")
    server, name = asyncpg_dsn(test_database_url).rsplit("/", 1)
    assert name.endswith("_test"), "tests drop their database: its name must end in _test"
    admin = await asyncpg.connect(f"{server}/postgres")
    try:
        await admin.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')
        await admin.execute(f'CREATE DATABASE "{name}"')
    finally:
        await admin.close()
    await asyncio.to_thread(migrate, test_database_url)
    await load(test_database_url, SAMPLE_INPUTS, sample=True)
    return test_database_url


@pytest.fixture(scope="session")
async def db(database):
    connection = await asyncpg.connect(asyncpg_dsn(database))
    yield connection
    await connection.close()


def make_settings(database: str, **overrides) -> Settings:
    values = {
        "database_url": database,
        "gemini_api_key": "",
        "gemini_fake": False,
        "prompt_version": "v1",
        "ai_credits_per_week": 10,
        "ai_global_per_day": 500,
        "http_cache_enabled": False,
        "allowed_origins": "http://localhost:3000",
        "bnkorpus_enabled": False,
    }
    if "ip_hash_secret" not in overrides:
        values["ip_hash_secret"] = _require_env("IP_HASH_SECRET")
    return Settings(_env_file=None, **(values | overrides))


@pytest.fixture
async def make_client(database, db):
    """Build an API client with chosen settings and AI client."""
    opened = []
    await db.execute(
        "TRUNCATE ai_cache, ai_rate, ai_credits, corpus_cache, word_of_day, search_hits, "
        "hidden_words, referral_codes, telegram_grants, users, credit_events, star_payments"
    )

    def factory(
        ai_client=None, ip="127.0.0.1", telegram_bot=None, corpus_client=None, **overrides
    ) -> httpx.AsyncClient:
        """`ip` is the visitor's address as the API sees it."""
        app = create_app(
            make_settings(database, **overrides),
            ai_client=ai_client,
            telegram_bot=telegram_bot,
            corpus_client=corpus_client,
        )
        transport = httpx.ASGITransport(app=app, client=(ip, 50000))
        client = httpx.AsyncClient(transport=transport, base_url="http://test")
        opened.append((client, app))
        return client

    yield factory
    for client, app in opened:
        await client.aclose()
        await app.state.engine.dispose()


@pytest.fixture
def client(make_client) -> httpx.AsyncClient:
    return make_client()
