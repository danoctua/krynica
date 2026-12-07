from datetime import UTC, datetime

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, RedirectResponse

from app.core.normalize import normalize
from app.models import ReferralCode
from app.schemas import (
    AiRequest,
    AiResponse,
    Credits,
    ReferralRedeemRequest,
    TextAiRequest,
    TextAiResponse,
    TextScanRequest,
    TextScanResponse,
)
from app.services import text_check
from app.services.ai import AiFailed, AiUnavailable
from app.services.corpus import CorpusUnavailable
from app.services.credits import NoCredits
from app.services.ratelimit import (
    RateLimited,
    check_referral_lockout,
    record_referral_failure,
    seconds_until,
)
from app.services.telegram import telegram_user_from_request
from app.services.visitors import issue_visitor_cookie, parse_visitor_cookie

router = APIRouter()

REF_COOKIE = "krynica_ref"
REF_MAX_AGE = 365 * 24 * 60 * 60
VID_COOKIE = "krynica_vid"
VID_MAX_AGE = 365 * 24 * 60 * 60


def error(status: int, detail: str, body: dict | None = None, **headers: str) -> JSONResponse:
    return JSONResponse(
        {"detail": detail, **(body or {})},
        status_code=status,
        headers={"Cache-Control": "no-store", **headers},
    )


def client_ip(request: Request) -> str:
    # Behind a proxy, uvicorn fills this from X-Forwarded-For (see --forwarded-allow-ips).
    return request.client.host if request.client else "unknown"


def _visitor_id(request: Request) -> str | None:
    return parse_visitor_cookie(
        request.cookies.get(VID_COOKIE), request.app.state.settings.ip_hash_secret
    )


def _set_ref_cookie(response: JSONResponse | RedirectResponse, request: Request, code: str) -> None:
    response.set_cookie(
        key=REF_COOKIE,
        value=code,
        max_age=REF_MAX_AGE,
        path="/",
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
    )


def _set_vid_cookie(response: JSONResponse, request: Request, token: str) -> None:
    response.set_cookie(
        key=VID_COOKIE,
        value=token,
        max_age=VID_MAX_AGE,
        path="/",
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
    )


@router.get("/api/ai-credits", response_model=Credits)
async def ai_credits(request: Request):
    tg_user = telegram_user_from_request(request)
    vid = _visitor_id(request)
    balance = await request.app.state.analyzer.credits_for(
        client_ip(request),
        referral_code=request.cookies.get(REF_COOKIE),
        tg_user=tg_user,
        visitor_id=vid,
    )
    response = JSONResponse(balance.model_dump(mode="json"), headers={"Cache-Control": "no-store"})
    if vid is None and tg_user is None:
        _, token = issue_visitor_cookie(request.app.state.settings.ip_hash_secret)
        _set_vid_cookie(response, request, token)
    return response


@router.post("/api/ai-analyze", response_model=AiResponse)
async def ai_analyze(request: Request, body: AiRequest):
    key = normalize(body.q)
    try:
        return await request.app.state.analyzer.analyze(
            key,
            client_ip(request),
            lemma=body.lemma,
            pos=body.pos,
            referral_code=request.cookies.get(REF_COOKIE),
            tg_user=telegram_user_from_request(request),
            visitor_id=_visitor_id(request),
        )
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


@router.post("/api/text-scan", response_model=TextScanResponse)
async def scan_text_route(request: Request, body: TextScanRequest):
    async with request.app.state.sessions() as session:
        result = await text_check.scan_text(session, body.text, body.standard)
    return JSONResponse(result.model_dump(mode="json"), headers={"Cache-Control": "no-store"})


@router.post("/api/ai-check-text", response_model=TextAiResponse)
async def ai_check_text(request: Request, body: TextAiRequest):
    try:
        result = await text_check.check_text_ai(
            request.app.state.analyzer,
            body.text,
            body.standard,
            client_ip(request),
            mode=body.mode,
            corpus=request.app.state.corpus,
            referral_code=request.cookies.get(REF_COOKIE),
            tg_user=telegram_user_from_request(request),
            visitor_id=_visitor_id(request),
        )
        return JSONResponse(result.model_dump(mode="json"), headers={"Cache-Control": "no-store"})
    except CorpusUnavailable:
        return error(503, "corpus_unavailable")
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


@router.get("/api/ref/{code}")
async def redeem_referral_link(request: Request, code: str):
    tg_user = telegram_user_from_request(request)
    if tg_user is None:
        return RedirectResponse(url="/profile", status_code=302)
    normalized = code.strip().lower()
    async with request.app.state.sessions() as session, session.begin():
        if await check_referral_lockout(session, tg_user.id) is not None:
            return RedirectResponse(url="/?ref=rate_limited", status_code=302)
        row = await session.get(ReferralCode, normalized) if normalized else None
        if not row or not row.enabled:
            await record_referral_failure(session, tg_user.id)
            return RedirectResponse(url="/?ref=invalid", status_code=302)
        active_code = row.code
    response = RedirectResponse(url="/", status_code=302)
    _set_ref_cookie(response, request, active_code)
    return response


@router.post("/api/referral", response_model=Credits)
async def redeem_referral(request: Request, body: ReferralRedeemRequest):
    tg_user = telegram_user_from_request(request)
    if tg_user is None:
        return error(401, "auth_required")
    normalized = body.code.strip().lower()
    async with request.app.state.sessions() as session, session.begin():
        retry_after = await check_referral_lockout(session, tg_user.id)
        if retry_after is not None:
            return error(429, "rate_limited", **{"Retry-After": str(retry_after)})
        row = await session.get(ReferralCode, normalized) if normalized else None
        if not row or not row.enabled:
            await record_referral_failure(session, tg_user.id)
            return error(404, "invalid_code")
        active_code = row.code
    balance = await request.app.state.analyzer.credits_for(
        client_ip(request),
        referral_code=active_code,
        tg_user=tg_user,
        visitor_id=_visitor_id(request),
    )
    response = JSONResponse(balance.model_dump(mode="json"), headers={"Cache-Control": "no-store"})
    _set_ref_cookie(response, request, active_code)
    return response


@router.delete("/api/referral", response_model=Credits)
async def clear_referral(request: Request):
    balance = await request.app.state.analyzer.credits_for(
        client_ip(request),
        referral_code=None,
        tg_user=telegram_user_from_request(request),
        visitor_id=_visitor_id(request),
    )
    response = JSONResponse(balance.model_dump(mode="json"), headers={"Cache-Control": "no-store"})
    response.delete_cookie(key=REF_COOKIE, path="/")
    return response