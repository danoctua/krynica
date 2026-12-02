"""Weekly AI credits per visitor. A week starts on Monday at 00:00 UTC.

`subject` is `ip:<hash>` until people can sign up; accounts will use `user:<id>`, and donated
credits will be added on top of the weekly allowance.
"""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.schemas import Credits
from app.services.visitors import visitor

_RESERVE = text(
    "INSERT INTO ai_credits (subject, week, used) VALUES (:subject, :week, 1) "
    "ON CONFLICT (subject, week) DO UPDATE SET used = ai_credits.used + 1 "
    "WHERE ai_credits.used < :limit RETURNING used"
)
_REFUND = text(
    "UPDATE ai_credits SET used = used - 1 WHERE subject = :subject AND week = :week AND used > 0"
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


async def reserve(session: AsyncSession, subject: str, limit: int, now: datetime) -> Credits:
    """Spend one credit, or raise NoCredits. Atomic: concurrent calls never overspend."""
    params = {"subject": subject, "week": week_start(now), "limit": limit}
    used = await session.scalar(_RESERVE, params) if limit > 0 else None
    if used is None:
        raise NoCredits(_credits(limit, limit, now))
    return _credits(limit, used, now)


async def refund(session: AsyncSession, subject: str, now: datetime) -> None:
    await session.execute(_REFUND, {"subject": subject, "week": week_start(now)})
