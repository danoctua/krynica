import hmac
import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.api.ai import REF_COOKIE, _set_vid_cookie, _visitor_id, client_ip, error
from app.models import ReferralCode
from app.schemas import InvoiceRequest, InvoiceResponse, ProfileResponse
from app.services import credits, inline, payments
from app.services.payments import STAR_PACKS, PaymentError
from app.services.telegram import telegram_user_from_request
from app.services.visitors import issue_visitor_cookie

log = logging.getLogger("krynica.payments")

router = APIRouter()


@router.get("/api/profile", response_model=ProfileResponse)
async def profile(request: Request):
    settings = request.app.state.settings
    tg_user = telegram_user_from_request(request)
    vid = _visitor_id(request)
    ip = client_ip(request)
    ref = request.cookies.get(REF_COOKIE)

    balance = await request.app.state.analyzer.credits_for(
        ip, referral_code=ref, tg_user=tg_user, visitor_id=vid
    )
    now = datetime.now(UTC)
    async with request.app.state.sessions() as session:
        subject, _, _ = await request.app.state.analyzer.resolve_quota(
            session, ip, ref, tg_user, now, visitor_id=vid
        )
        normalized_ref = ref.strip().lower() if ref else ""
        ref_row = await session.get(ReferralCode, normalized_ref) if normalized_ref else None
        active_referral = ref_row.code if ref_row and ref_row.enabled else None
        events = await credits.recent_events(
            session,
            subject=subject,
            telegram_user_id=tg_user.id if tg_user is not None else None,
            limit=50,
        )

    body = ProfileResponse(
        credits=balance,
        packs=list(STAR_PACKS),
        stars_enabled=payments.stars_enabled(settings),
        stars_per_credit=max(1, settings.stars_per_credit),
        min_credits=payments.MIN_PURCHASE_CREDITS,
        max_credits=payments.MAX_PURCHASE_CREDITS,
        active_referral=active_referral,
        events=events,
    )
    response = JSONResponse(body.model_dump(mode="json"), headers={"Cache-Control": "no-store"})
    if vid is None and tg_user is None:
        _, token = issue_visitor_cookie(settings.ip_hash_secret)
        _set_vid_cookie(response, request, token)
    return response


@router.post("/api/payments/stars/invoice", response_model=InvoiceResponse)
async def create_stars_invoice_route(request: Request, body: InvoiceRequest):
    settings = request.app.state.settings
    tg_user = telegram_user_from_request(request)
    if tg_user is None:
        return error(401, "auth_required")
    if not payments.stars_enabled(settings):
        return error(503, "stars_unavailable")

    try:
        invoice = await payments.create_stars_invoice(
            request.app.state.sessions,
            request.app.state.telegram_bot,
            settings,
            tg_user,
            pack_id=body.pack_id,
            credits_amount=body.credits,
        )
    except ValueError:
        return error(400, "invalid_pack")
    except (PaymentError, Exception) as exc:
        log.warning("createInvoiceLink failed: %s", type(exc).__name__)
        return error(502, "invoice_failed")

    return JSONResponse(invoice.model_dump(mode="json"), headers={"Cache-Control": "no-store"})


@router.post("/api/telegram/webhook")
async def telegram_webhook(request: Request):
    settings = request.app.state.settings
    expected_secret = settings.telegram_webhook_secret
    provided_secret = request.headers.get("x-telegram-bot-api-secret-token", "")
    if not expected_secret or not hmac.compare_digest(provided_secret, expected_secret):
        return error(403, "forbidden")

    try:
        update = await request.json()
    except ValueError:
        return error(400, "invalid_json")
    if not isinstance(update, dict):
        return JSONResponse({"ok": True})

    if isinstance(pre_checkout := update.get("pre_checkout_query"), dict):
        async with request.app.state.sessions() as session:
            await payments.handle_pre_checkout(
                session, request.app.state.telegram_bot, settings, pre_checkout
            )
        return JSONResponse({"ok": True})

    if isinstance(inline_query := update.get("inline_query"), dict):
        async with request.app.state.sessions() as session:
            await inline.handle_inline_query(
                session, request.app.state.telegram_bot, settings, inline_query
            )
        return JSONResponse({"ok": True})

    message = update.get("message")
    if isinstance(message, dict) and isinstance(
        payment := message.get("successful_payment"), dict
    ):
        tg_user_id = (message.get("from") or {}).get("id")
        if isinstance(tg_user_id, int) and not isinstance(tg_user_id, bool) and tg_user_id > 0:
            async with request.app.state.sessions() as session, session.begin():
                await payments.handle_successful_payment(
                    session, tg_user_id=tg_user_id, payment_info=payment
                )
    return JSONResponse({"ok": True})
