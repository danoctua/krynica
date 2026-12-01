from datetime import UTC, datetime

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.core.normalize import normalize
from app.schemas import AiRequest, AiResponse, Credits
from app.services.ai import AiFailed, AiUnavailable
from app.services.credits import NoCredits
from app.services.ratelimit import RateLimited, seconds_until

router = APIRouter()


def error(status: int, detail: str, body: dict | None = None, **headers: str) -> JSONResponse:
    return JSONResponse(
        {"detail": detail, **(body or {})},
        status_code=status,
        headers={"Cache-Control": "no-store", **headers},
    )


def client_ip(request: Request) -> str:
    # Behind a proxy, uvicorn fills this from X-Forwarded-For (see --forwarded-allow-ips).
    return request.client.host if request.client else "unknown"


@router.get("/api/ai-credits", response_model=Credits)
async def ai_credits(request: Request):
    balance = await request.app.state.analyzer.credits_for(client_ip(request))
    return JSONResponse(balance.model_dump(mode="json"), headers={"Cache-Control": "no-store"})


@router.post("/api/ai-analyze", response_model=AiResponse)
async def ai_analyze(request: Request, body: AiRequest):
    key = normalize(body.q)
    try:
        return await request.app.state.analyzer.analyze(key, client_ip(request))
    except AiUnavailable:
        return error(503, "ai_unavailable")
    except AiFailed:
        return error(502, "ai_failed")
    except NoCredits as spent:
        wait = seconds_until(spent.credits.resets_at, datetime.now(UTC))
        return error(
            429,
            "no_credits",
            {"credits": spent.credits.model_dump(mode="json")},
            **{"Retry-After": str(wait)},
        )
    except RateLimited as limited:
        return error(429, "rate_limited", **{"Retry-After": str(limited.retry_after)})
