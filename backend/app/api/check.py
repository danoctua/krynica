import hashlib

from fastapi import APIRouter, Query, Request, Response

from app.core.normalize import normalize
from app.schemas import AutocompleteResponse, CheckResponse, Mode
from app.services import lookup

router = APIRouter()


def cache_control(request: Request) -> str:
    settings = request.app.state.settings
    if settings.http_cache_enabled:
        return f"public, max-age={settings.http_cache_ttl}, stale-while-revalidate=86400"
    return "no-store"


def etag_for(result: CheckResponse, mode: str) -> str:
    ai = result.ai_cached.model_dump_json() if result.ai_cached else ""
    basis = "|".join((result.dataset, result.key, mode, result.query, ai))
    return f'"{hashlib.sha256(basis.encode()).hexdigest()[:24]}"'


def matches(if_none_match: str | None, etag: str) -> bool:
    if not if_none_match:
        return False
    tags = {tag.strip().removeprefix("W/") for tag in if_none_match.split(",")}
    return etag in tags or "*" in tags


@router.get("/api/check", response_model=CheckResponse)
async def check(
    request: Request,
    response: Response,
    q: str = Query(""),
    mode: Mode = "all",
):
    key = normalize(q)
    async with request.app.state.sessions() as session, session.begin():
        result = await lookup.check(
            session,
            q.strip(),
            key,
            mode,
            request.app.state.settings.effective_prompt_version,
        )
    headers = {"Cache-Control": cache_control(request), "ETag": etag_for(result, mode)}
    if matches(request.headers.get("if-none-match"), headers["ETag"]):
        return Response(status_code=304, headers=headers)
    response.headers.update(headers)
    return result


@router.get("/api/suggest", response_model=AutocompleteResponse)
async def suggest(
    request: Request,
    response: Response,
    q: str = Query(""),
    mode: Mode = "all",
    limit: int = Query(7, ge=1, le=12),
):
    async with request.app.state.sessions() as session:
        items = await lookup.autocomplete(session, q, mode, limit)
    response.headers["Cache-Control"] = cache_control(request)
    return AutocompleteResponse(query=q.strip(), items=items)
