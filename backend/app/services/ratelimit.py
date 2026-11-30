"""Postgres-backed limits for uncached AI calls, shared across uvicorn workers."""

import hashlib
from datetime import UTC, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

_BUMP = text(
    "INSERT INTO ai_rate (bucket, count) VALUES (:bucket, 1) "
    "ON CONFLICT (bucket) DO UPDATE SET count = ai_rate.count + 1 RETURNING count"
)
# Every bucket ends in its UTC date, optionally followed by the hour.
_CLEANUP = text("DELETE FROM ai_rate WHERE substring(bucket from ':([0-9]{8})[0-9]*$') < :cutoff")


class RateLimited(Exception):
    def __init__(self, retry_after: int):
        super().__init__(retry_after)
        self.retry_after = retry_after


def ip_hash(ip: str, secret: str, now: datetime) -> str:
    return hashlib.sha256(f"{secret}:{now:%Y%m%d}:{ip}".encode()).hexdigest()[:16]


def _seconds_until(moment: datetime, now: datetime) -> int:
    return max(1, int((moment - now).total_seconds()) + 1)


async def consume(
    session: AsyncSession,
    ip: str,
    *,
    secret: str,
    per_ip_hour: int,
    per_day: int,
    now: datetime | None = None,
) -> None:
    """Count one uncached call, or raise RateLimited. Commits its own transaction."""
    now = now or datetime.now(UTC)
    hour = now.replace(minute=0, second=0, microsecond=0)
    async with session.begin():
        count = await session.scalar(
            _BUMP, {"bucket": f"ip:{ip_hash(ip, secret, now)}:{now:%Y%m%d%H}"}
        )
        limited = None
        if count > per_ip_hour:
            limited = _seconds_until(hour + timedelta(hours=1), now)
        else:
            total = await session.scalar(_BUMP, {"bucket": f"global:{now:%Y%m%d}"})
            if total > per_day:
                limited = _seconds_until(hour.replace(hour=0) + timedelta(days=1), now)
    if limited:
        raise RateLimited(limited)


async def cleanup(session: AsyncSession, now: datetime | None = None) -> None:
    cutoff = (now or datetime.now(UTC)) - timedelta(days=2)
    async with session.begin():
        await session.execute(_CLEANUP, {"cutoff": f"{cutoff:%Y%m%d}"})
