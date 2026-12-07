import logging
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import SQLAlchemyError

from app import logs
from app.api import admin, ai, auth, check, corpus, health, home, payments
from app.core.normalize import InvalidWord
from app.db import make_engine, make_sessionmaker
from app.services import ratelimit
from app.services.ai import AiClient, Analyzer, make_client, prune_stale_cache
from app.services.corpus import CorpusClient, CorpusService
from app.services.payments import HttpTelegramBotClient, TelegramBotClient
from app.settings import Settings, get_settings

log = logging.getLogger("krynica.api")

_DEFAULT = object()


def create_app(
    settings: Settings | None = None,
    ai_client: AiClient | None = _DEFAULT,
    telegram_bot: TelegramBotClient | None = None,
    corpus_client: CorpusClient | None = _DEFAULT,
) -> FastAPI:
    settings = settings or get_settings()
    logs.configure()
    engine = make_engine(settings)
    sessions = make_sessionmaker(engine)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        try:
            async with sessions() as session:
                await ratelimit.cleanup(session)
                await prune_stale_cache(session, settings.effective_prompt_version)
                await app.state.corpus.prune_expired(session)
        except Exception as error:  # the API still starts; /health reports the database
            log.warning("cleanup skipped: %s", type(error).__name__)
        yield
        await engine.dispose()

    app = FastAPI(title="Krynica API", version="1.0", lifespan=lifespan)
    app.state.settings = settings
    app.state.engine = engine
    app.state.sessions = sessions
    corpus_inst = CorpusService(
        settings,
        sessions,
        None if corpus_client is _DEFAULT else corpus_client,
    )
    app.state.corpus = corpus_inst
    client = make_client(settings) if ai_client is _DEFAULT else ai_client
    app.state.analyzer = Analyzer(settings, sessions, client, corpus=corpus_inst)
    app.state.telegram_bot = telegram_bot or HttpTelegramBotClient()

    @app.middleware("http")
    async def access_log(request: Request, call_next):
        started = time.perf_counter()
        response = await call_next(request)
        log.info(
            "request",
            extra={
                "fields": {
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                    "ms": round((time.perf_counter() - started) * 1000, 1),
                }
            },
        )
        return response

    # Added last so it is outermost and error responses carry CORS headers too.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "If-None-Match", "X-Telegram-Init-Data"],
        expose_headers=["ETag", "Retry-After"],
    )

    @app.exception_handler(InvalidWord)
    async def invalid_word(request: Request, error: InvalidWord):
        return JSONResponse(
            {"detail": "invalid_word"}, status_code=422, headers={"Cache-Control": "no-store"}
        )

    @app.exception_handler(SQLAlchemyError)
    @app.exception_handler(OSError)
    async def database_error(request: Request, error: Exception):
        log.error("database error: %s", type(error).__name__)
        return JSONResponse(
            {"detail": "unavailable"}, status_code=503, headers={"Cache-Control": "no-store"}
        )

    app.include_router(check.router)
    app.include_router(corpus.router)
    app.include_router(ai.router)
    app.include_router(auth.router)
    app.include_router(payments.router)
    app.include_router(admin.router)
    app.include_router(home.router)
    app.include_router(health.router)
    return app


def __getattr__(name: str):
    if name == "app":
        return create_app()
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")
