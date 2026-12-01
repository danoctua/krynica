"""Postgres-backed counters shared across uvicorn workers."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.visitors import visitor

_BUMP = text(
    "INSERT INTO ai_rate (bucket, count) VALUES (:bucket, 1) "
    "ON CONFLICT (bucket) DO UPDATE SET count = ai_rate.count + 1 RETURNING count"
)
_UNBUMP = text("UPDATE ai_rate SET count = count - 1 WHERE bucket = :bucket AND count > 0")
# Every bucket ends in its UTC date, optionally followed by the hour.
_CLEANUP = text("DELETE FROM ai_rate WHERE substring(bucket from ':([0-9]{8})[0-9]*$') < :cutoff")


class RateLimited(Exception):
    def __init__(self, retry_after: int):
        super().__init__(retry_after)
        self.retry_after = retry_after


def ip_hash(ip: str, secret: str, now: datetime) -> str:
    """Daily visitor identity, for counters that reset within a day."""
    return visitor(ip, secret, f"{now:%Y%m%d}")


def seconds_until(moment: datetime, now: datetime) -> int:
    return max(1, int((moment - now).total_seconds()) + 1)


def next_midnight(now: datetime) -> datetime:
    return datetime.combine(now.date() + timedelta(days=1), datetime.min.time(), UTC)


def _global_bucket(now: datetime) -> str:
    return f"global:{now:%Y%m%d}"


async def consume_global(session: AsyncSession, per_day: int, now: datetime) -> None:
    """Count one uncached AI call against the daily cap for everyone, or raise RateLimited."""
    total = await session.scalar(_BUMP, {"bucket": _global_bucket(now)})
    if total > per_day:
        raise RateLimited(seconds_until(next_midnight(now), now))


async def release_global(session: AsyncSession, now: datetime) -> None:
    await session.execute(_UNBUMP, {"bucket": _global_bucket(now)})


async def within_hourly(session: AsyncSession, name: str, ip: str, secret: str, limit: int) -> bool:
    """Count one event for this visitor this hour; False once over `limit`."""
    now = datetime.now(UTC)
    bucket = f"{name}:{ip_hash(ip, secret, now)}:{now:%Y%m%d%H}"
    return await session.scalar(_BUMP, {"bucket": bucket}) <= limit


async def cleanup(session: AsyncSession, now: datetime | None = None) -> None:
    """Drop counters and records no longer needed."""
    now = now or datetime.now(UTC)
    today: date = now.date()
    async with session.begin():
        cutoff = now - timedelta(days=2)
        await session.execute(_CLEANUP, {"cutoff": f"{cutoff:%Y%m%d}"})
        await session.execute(
            text("DELETE FROM search_hits WHERE day < :day"), {"day": today - timedelta(days=30)}
        )
        await session.execute(
            text("DELETE FROM ai_credits WHERE week < :week"), {"week": today - timedelta(weeks=8)}
        )
