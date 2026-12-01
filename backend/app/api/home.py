from datetime import UTC, datetime

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse

from app.api.ai import client_ip
from app.core.normalize import InvalidWord, normalize
from app.schemas import HitRequest, Popular, WordOfDay
from app.services import home, ratelimit

router = APIRouter()


def cached_for(request: Request, seconds: int) -> dict[str, str]:
    if request.app.state.settings.http_cache_enabled:
        return {"Cache-Control": f"public, max-age={seconds}"}
    return {"Cache-Control": "no-store"}


@router.get("/api/word-of-day", response_model=WordOfDay)
async def word_of_day(request: Request):
    now = datetime.now(UTC)
    async with request.app.state.sessions() as session, session.begin():
        result = await home.word_of_day(session, now.date())
    if result is None:
        return JSONResponse({"detail": "not_found"}, 404, headers={"Cache-Control": "no-store"})
    # Until the next UTC midnight, when the word changes.
    headers = cached_for(request, ratelimit.seconds_until(ratelimit.next_midnight(now), now))
    return JSONResponse(result.model_dump(mode="json"), headers=headers)


@router.get("/api/popular", response_model=Popular)
async def popular(request: Request):
    async with request.app.state.sessions() as session:
        result = await home.popular(session, request.app.state.settings, home.today())
    return JSONResponse(result.model_dump(mode="json"), headers=cached_for(request, 600))


@router.post("/api/hits", status_code=204)
async def hits(request: Request, body: HitRequest):
    """A search the visitor actually looked at. Always 204, whatever was recorded."""
    settings = request.app.state.settings
    try:
        key = normalize(body.q)
    except InvalidWord:
        return Response(status_code=204)
    ip = client_ip(request)
    async with request.app.state.sessions() as session, session.begin():
        if await ratelimit.within_hourly(
            session, "hits", ip, settings.ip_hash_secret, settings.hits_per_hour
        ):
            await home.record_hit(session, key, ip, settings, datetime.now(UTC))
    return Response(status_code=204)
