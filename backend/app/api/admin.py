import re
import secrets
import string
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select

from app.models import AiCredit, AiRate, ReferralCode, TelegramGrant
from app.schemas import (
    AdminOverview,
    CreditEventOut,
    ReferralCodeCreate,
    ReferralCodeOut,
    ReferralCodeUpdate,
    TelegramGrantCreate,
    TelegramGrantOut,
    TelegramGrantUpdate,
)
from app.services import credits
from app.services.credits import week_start
from app.services.telegram import TelegramUser, telegram_user_from_request

router = APIRouter(prefix="/api/admin")

_CODE_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{1,31}$")
_CODE_ALPHABET = string.ascii_lowercase + string.digits


def require_admin(request: Request) -> TelegramUser:
    tg_user = telegram_user_from_request(request)
    if tg_user is None or tg_user.id not in request.app.state.settings.admin_tg_ids:
        raise HTTPException(status_code=403, detail="forbidden")
    return tg_user


def _normalize_code(raw: str | None) -> str:
    if raw is None or not raw.strip():
        return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(10))
    code = raw.strip().lower()
    if not _CODE_RE.fullmatch(code):
        raise HTTPException(status_code=422, detail="invalid_code_format")
    return code


def _code_out(row: ReferralCode, used: int, base_limit: int) -> ReferralCodeOut:
    return ReferralCodeOut(
        code=row.code,
        label=row.label,
        extra_credits=row.extra_credits,
        enabled=row.enabled,
        used_this_week=used,
        limit=base_limit + row.extra_credits,
        created_at=row.created_at,
    )


def _grant_out(row: TelegramGrant, used: int, base_limit: int) -> TelegramGrantOut:
    return TelegramGrantOut(
        telegram_user_id=row.telegram_user_id,
        label=row.label,
        extra_credits=row.extra_credits,
        enabled=row.enabled,
        used_this_week=used,
        limit=base_limit + row.extra_credits,
        created_at=row.created_at,
    )


@router.get("/overview", response_model=AdminOverview)
async def overview(request: Request, _: TelegramUser = Depends(require_admin)):
    settings = request.app.state.settings
    now = datetime.now(UTC)
    week = week_start(now)
    global_bucket = f"global:{now:%Y%m%d}"

    async with request.app.state.sessions() as session:
        codes = (
            await session.scalars(select(ReferralCode).order_by(ReferralCode.created_at.desc()))
        ).all()
        grants = (
            await session.scalars(select(TelegramGrant).order_by(TelegramGrant.created_at.desc()))
        ).all()
        credits_rows = (
            await session.scalars(select(AiCredit).where(AiCredit.week == week))
        ).all()
        usage = {row.subject: row.used for row in credits_rows}
        rate = await session.get(AiRate, global_bucket)

    return AdminOverview(
        week=week,
        base_limit=settings.ai_credits_per_week,
        global_used_today=rate.count if rate else 0,
        global_daily_limit=settings.ai_global_per_day,
        codes=[
            _code_out(row, usage.get(f"code:{row.code}", 0), settings.ai_credits_per_week)
            for row in codes
        ],
        telegram_grants=[
            _grant_out(
                row, usage.get(f"tg:{row.telegram_user_id}", 0), settings.ai_credits_per_week
            )
            for row in grants
        ],
    )


@router.post("/codes", response_model=ReferralCodeOut, status_code=201)
async def create_code(
    request: Request, body: ReferralCodeCreate, _: TelegramUser = Depends(require_admin)
):
    code = _normalize_code(body.code)
    base_limit = request.app.state.settings.ai_credits_per_week
    week = week_start(datetime.now(UTC))

    async with request.app.state.sessions() as session, session.begin():
        if await session.get(ReferralCode, code):
            raise HTTPException(status_code=409, detail="code_exists")
        row = ReferralCode(
            code=code,
            label=body.label.strip(),
            extra_credits=body.extra_credits,
            enabled=True,
        )
        session.add(row)
        await session.flush()
        await session.refresh(row)
        used_row = await session.get(AiCredit, (f"code:{code}", week))
        used = used_row.used if used_row else 0
    return _code_out(row, used, base_limit)


@router.patch("/codes/{code}", response_model=ReferralCodeOut)
async def update_code(
    request: Request,
    code: str,
    body: ReferralCodeUpdate,
    _: TelegramUser = Depends(require_admin),
):
    normalized = code.strip().lower()
    base_limit = request.app.state.settings.ai_credits_per_week
    week = week_start(datetime.now(UTC))

    async with request.app.state.sessions() as session, session.begin():
        row = await session.get(ReferralCode, normalized)
        if not row:
            raise HTTPException(status_code=404, detail="not_found")
        if body.label is not None:
            row.label = body.label.strip()
        if body.extra_credits is not None:
            row.extra_credits = body.extra_credits
        if body.enabled is not None:
            row.enabled = body.enabled
        await session.flush()
        await session.refresh(row)
        used_row = await session.get(AiCredit, (f"code:{row.code}", week))
        used = used_row.used if used_row else 0
    return _code_out(row, used, base_limit)


@router.delete("/codes/{code}", status_code=204)
async def delete_code(request: Request, code: str, _: TelegramUser = Depends(require_admin)):
    normalized = code.strip().lower()
    async with request.app.state.sessions() as session, session.begin():
        row = await session.get(ReferralCode, normalized)
        if not row:
            raise HTTPException(status_code=404, detail="not_found")
        await session.delete(row)
    return Response(status_code=204)


@router.post("/telegram", response_model=TelegramGrantOut, status_code=201)
async def create_telegram_grant(
    request: Request, body: TelegramGrantCreate, _: TelegramUser = Depends(require_admin)
):
    base_limit = request.app.state.settings.ai_credits_per_week
    week = week_start(datetime.now(UTC))

    async with request.app.state.sessions() as session, session.begin():
        if await session.get(TelegramGrant, body.telegram_user_id):
            raise HTTPException(status_code=409, detail="grant_exists")
        row = TelegramGrant(
            telegram_user_id=body.telegram_user_id,
            label=body.label.strip(),
            extra_credits=body.extra_credits,
            enabled=True,
        )
        session.add(row)
        await session.flush()
        await session.refresh(row)
        used_row = await session.get(AiCredit, (f"tg:{row.telegram_user_id}", week))
        used = used_row.used if used_row else 0
    return _grant_out(row, used, base_limit)


@router.patch("/telegram/{telegram_user_id}", response_model=TelegramGrantOut)
async def update_telegram_grant(
    request: Request,
    telegram_user_id: int,
    body: TelegramGrantUpdate,
    _: TelegramUser = Depends(require_admin),
):
    base_limit = request.app.state.settings.ai_credits_per_week
    week = week_start(datetime.now(UTC))

    async with request.app.state.sessions() as session, session.begin():
        row = await session.get(TelegramGrant, telegram_user_id)
        if not row:
            raise HTTPException(status_code=404, detail="not_found")
        if body.label is not None:
            row.label = body.label.strip()
        if body.extra_credits is not None:
            row.extra_credits = body.extra_credits
        if body.enabled is not None:
            row.enabled = body.enabled
        await session.flush()
        await session.refresh(row)
        used_row = await session.get(AiCredit, (f"tg:{row.telegram_user_id}", week))
        used = used_row.used if used_row else 0
    return _grant_out(row, used, base_limit)


@router.delete("/telegram/{telegram_user_id}", status_code=204)
async def delete_telegram_grant(
    request: Request, telegram_user_id: int, _: TelegramUser = Depends(require_admin)
):
    async with request.app.state.sessions() as session, session.begin():
        row = await session.get(TelegramGrant, telegram_user_id)
        if not row:
            raise HTTPException(status_code=404, detail="not_found")
        await session.delete(row)
    return Response(status_code=204)


@router.get("/credit-logs", response_model=list[CreditEventOut])
async def admin_credit_logs(
    request: Request,
    limit: int = 50,
    _: TelegramUser = Depends(require_admin),
):
    bounded = max(1, min(limit, 200))
    async with request.app.state.sessions() as session:
        return await credits.all_recent_events(session, limit=bounded)
