from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.api.ai import REF_COOKIE, _visitor_id, client_ip, error
from app.schemas import Credits, TelegramLoginRequest
from app.services.telegram import (
    SESSION_COOKIE,
    SESSION_MAX_AGE,
    issue_session_cookie,
    verify_login_widget,
)

router = APIRouter()


@router.post("/api/auth/telegram", response_model=Credits)
async def telegram_login(request: Request, body: TelegramLoginRequest):
    settings = request.app.state.settings
    user = verify_login_widget(body.model_dump(exclude_none=True), settings.telegram_bot_token)
    if user is None:
        return error(401, "invalid_telegram_auth")
    balance = await request.app.state.analyzer.credits_for(
        client_ip(request),
        referral_code=request.cookies.get(REF_COOKIE),
        tg_user=user,
        visitor_id=_visitor_id(request),
    )
    response = JSONResponse(balance.model_dump(mode="json"), headers={"Cache-Control": "no-store"})
    response.set_cookie(
        key=SESSION_COOKIE,
        value=issue_session_cookie(user, settings.ip_hash_secret),
        max_age=SESSION_MAX_AGE,
        path="/",
        httponly=True,
        samesite="lax",
        secure=request.url.scheme == "https",
    )
    return response


@router.post("/api/auth/logout", response_model=Credits)
async def telegram_logout(request: Request):
    balance = await request.app.state.analyzer.credits_for(
        client_ip(request),
        referral_code=request.cookies.get(REF_COOKIE),
        tg_user=None,
        visitor_id=_visitor_id(request),
    )
    response = JSONResponse(balance.model_dump(mode="json"), headers={"Cache-Control": "no-store"})
    response.delete_cookie(key=SESSION_COOKIE, path="/")
    return response
