from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.core.normalize import normalize
from app.schemas import AiRequest, AiResponse
from app.services.ai import AiFailed, AiUnavailable
from app.services.ratelimit import RateLimited

router = APIRouter()


def error(status: int, detail: str, **headers: str) -> JSONResponse:
    return JSONResponse(
        {"detail": detail}, status_code=status, headers={"Cache-Control": "no-store", **headers}
    )


@router.post("/api/ai-analyze", response_model=AiResponse)
async def ai_analyze(request: Request, body: AiRequest):
    key = normalize(body.q)
    # Behind Caddy, uvicorn fills this from X-Forwarded-For (see --forwarded-allow-ips).
    client_ip = request.client.host if request.client else "unknown"
    try:
        return await request.app.state.analyzer.analyze(key, client_ip)
    except AiUnavailable:
        return error(503, "ai_unavailable")
    except AiFailed:
        return error(502, "ai_failed")
    except RateLimited as limited:
        return error(429, "rate_limited", **{"Retry-After": str(limited.retry_after)})
