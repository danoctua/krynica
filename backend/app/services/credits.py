"""Weekly AI credits per visitor. A week starts on Monday at 00:00 UTC.

`subject` is `ip:<hash>` until people can sign up; accounts will use `user:<id>`, and donated
credits will be added on top of the weekly allowance.
"""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas import CreditEventOut, Credits
from app.services.visitors import visitor

_RESERVE = text(
    "INSERT INTO ai_credits (subject, week, used) VALUES (:subject, :week, :amount) "
    "ON CONFLICT (subject, week) DO UPDATE SET used = ai_credits.used + :amount "
    "WHERE ai_credits.used + :amount <= :limit RETURNING used"
)
_REFUND = text(
    "UPDATE ai_credits SET used = GREATEST(0, used - :amount) "
    "WHERE subject = :subject AND week = :week AND used > 0"
)
_USED = text("SELECT used FROM ai_credits WHERE subject = :subject AND week = :week")


class NoCredits(Exception):
    def __init__(self, credits: Credits):
        super().__init__(credits.resets_at)
        self.credits = credits


def week_start(now: datetime) -> date:
    return now.date() - timedelta(days=now.weekday())


def resets_at(now: datetime) -> datetime:
    return datetime.combine(week_start(now) + timedelta(weeks=1), datetime.min.time(), UTC)


def subject_for(ip: str, secret: str, now: datetime) -> str:
    # A weekly salt keeps the identity stable for the whole week.
    return f"ip:{visitor(ip, secret, f'week:{week_start(now)}')}"


def ip_cap_subject_for(ip: str, secret: str, now: datetime) -> str:
    return f"ipcap:{visitor(ip, secret, f'week:{week_start(now)}')}"


def _credits(limit: int, used: int, now: datetime, enabled: bool = True) -> Credits:
    return Credits(
        enabled=enabled, limit=limit, remaining=max(0, limit - used), resets_at=resets_at(now)
    )


async def used(session: AsyncSession, subject: str, now: datetime) -> int:
    return await session.scalar(_USED, {"subject": subject, "week": week_start(now)}) or 0


async def status(
    session: AsyncSession, subject: str, limit: int, now: datetime, enabled: bool = True
) -> Credits:
    return _credits(limit, await used(session, subject, now), now, enabled)


async def reserve(
    session: AsyncSession, subject: str, limit: int, now: datetime, amount: int = 1
) -> Credits:
    """Spend `amount` credits, or raise NoCredits. Atomic: concurrent calls never overspend."""
    params = {"subject": subject, "week": week_start(now), "limit": limit, "amount": amount}
    used_val = await session.scalar(_RESERVE, params) if limit >= amount and amount > 0 else None
    if used_val is None:
        raise NoCredits(_credits(limit, limit, now))
    return _credits(limit, used_val, now)


async def refund(
    session: AsyncSession, subject: str, now: datetime, amount: int = 1
) -> None:
    if amount <= 0:
        return
    await session.execute(
        _REFUND, {"subject": subject, "week": week_start(now), "amount": amount}
    )


async def paid_balance(session: AsyncSession, telegram_user_id: int) -> int:
    val = await session.scalar(
        text("SELECT paid_credits FROM users WHERE telegram_user_id = :id"),
        {"id": telegram_user_id},
    )
    return int(val or 0)


async def reserve_paid(
    session: AsyncSession, telegram_user_id: int, amount: int = 1
) -> int | None:
    if amount <= 0:
        return await paid_balance(session, telegram_user_id)
    val = await session.scalar(
        text(
            "UPDATE users SET paid_credits = paid_credits - :amount "
            "WHERE telegram_user_id = :id AND paid_credits >= :amount RETURNING paid_credits"
        ),
        {"id": telegram_user_id, "amount": amount},
    )
    return int(val) if val is not None else None


async def refund_paid(
    session: AsyncSession, telegram_user_id: int, amount: int = 1
) -> None:
    if amount <= 0:
        return
    await session.execute(
        text("UPDATE users SET paid_credits = paid_credits + :amount WHERE telegram_user_id = :id"),
        {"id": telegram_user_id, "amount": amount},
    )


async def add_paid(session: AsyncSession, telegram_user_id: int, amount: int) -> int:
    val = await session.scalar(
        text(
            "INSERT INTO users (telegram_user_id, paid_credits, last_seen_at) "
            "VALUES (:id, :amount, now()) "
            "ON CONFLICT (telegram_user_id) DO UPDATE SET "
            "paid_credits = users.paid_credits + :amount, "
            "last_seen_at = now() "
            "RETURNING paid_credits"
        ),
        {"id": telegram_user_id, "amount": amount},
    )
    return int(val or 0)


async def log_event(
    session: AsyncSession,
    *,
    subject: str,
    telegram_user_id: int | None,
    kind: str,
    bucket: str,
    delta: int,
    action: str = "",
    ref: str = "",
) -> None:
    await session.execute(
        text(
            "INSERT INTO credit_events "
            "(subject, telegram_user_id, kind, bucket, delta, action, ref) "
            "VALUES (:subject, :tg_id, :kind, :bucket, :delta, :action, :ref)"
        ),
        {
            "subject": subject,
            "tg_id": telegram_user_id,
            "kind": kind,
            "bucket": bucket,
            "delta": delta,
            "action": action,
            "ref": ref,
        },
    )


async def recent_events(
    session: AsyncSession,
    *,
    subject: str,
    telegram_user_id: int | None = None,
    limit: int = 50,
) -> list[CreditEventOut]:
    if telegram_user_id is not None:
        rows = (
            await session.execute(
                text(
                    "SELECT id, kind, bucket, delta, action, ref, created_at "
                    "FROM credit_events WHERE telegram_user_id = :tg_id "
                    "ORDER BY created_at DESC, id DESC LIMIT :limit"
                ),
                {"tg_id": telegram_user_id, "limit": limit},
            )
        ).all()
    else:
        rows = (
            await session.execute(
                text(
                    "SELECT id, kind, bucket, delta, action, ref, created_at "
                    "FROM credit_events WHERE subject = :subject "
                    "ORDER BY created_at DESC, id DESC LIMIT :limit"
                ),
                {"subject": subject, "limit": limit},
            )
        ).all()
    return [
        CreditEventOut(
            id=r.id,
            kind=r.kind,
            bucket=r.bucket,
            delta=r.delta,
            action=r.action,
            ref=r.ref,
            created_at=r.created_at,
        )
        for r in rows
    ]


async def all_recent_events(session: AsyncSession, *, limit: int = 50) -> list[CreditEventOut]:
    rows = (
        await session.execute(
            text(
                "SELECT id, kind, bucket, delta, action, ref, created_at "
                "FROM credit_events ORDER BY created_at DESC, id DESC LIMIT :limit"
            ),
            {"limit": limit},
        )
    ).all()
    return [
        CreditEventOut(
            id=r.id,
            kind=r.kind,
            bucket=r.bucket,
            delta=r.delta,
            action=r.action,
            ref=r.ref,
            created_at=r.created_at,
        )
        for r in rows
    ]
