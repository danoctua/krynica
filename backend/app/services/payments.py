"""Telegram Stars payments: invoice links, Bot API calls, and webhook settlement."""

import logging
import uuid
from typing import Protocol

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models import StarPayment
from app.schemas import InvoiceResponse, StarPackOut
from app.services import credits
from app.services.telegram import TelegramUser
from app.settings import Settings

log = logging.getLogger("krynica.payments")

MIN_PURCHASE_CREDITS = 1
MAX_PURCHASE_CREDITS = 500


def _credits_title(count: int) -> str:
    mod100 = count % 100
    mod10 = count % 10
    if mod10 == 1 and mod100 != 11:
        noun = "крэдыт"
    elif 2 <= mod10 <= 4 and not (12 <= mod100 <= 14):
        noun = "крэдыты"
    else:
        noun = "крэдытаў"
    return f"{count} {noun}"


STAR_PACKS: tuple[StarPackOut, ...] = (
    StarPackOut(id="pack_1", credits=1, stars=3, title="1 крэдыт"),
    StarPackOut(id="pack_5", credits=5, stars=15, title="5 крэдытаў"),
    StarPackOut(id="pack_20", credits=20, stars=60, title="20 крэдытаў"),
)
STAR_PACKS_BY_ID: dict[str, StarPackOut] = {pack.id: pack for pack in STAR_PACKS}


class PaymentError(Exception):
    pass


class TelegramBotClient(Protocol):
    async def create_invoice_link(
        self,
        bot_token: str,
        *,
        title: str,
        description: str,
        payload: str,
        stars: int,
    ) -> str: ...

    async def answer_pre_checkout_query(
        self,
        bot_token: str,
        pre_checkout_query_id: str,
        *,
        ok: bool,
        error_message: str | None = None,
    ) -> None: ...

    async def refund_star_payment(
        self,
        bot_token: str,
        *,
        user_id: int,
        telegram_payment_charge_id: str,
    ) -> None: ...

    async def answer_inline_query(
        self,
        bot_token: str,
        inline_query_id: str,
        *,
        results: list[dict],
        cache_time: int = 300,
    ) -> None: ...


class HttpTelegramBotClient:
    def __init__(self, timeout: float = 8.0):
        self.timeout = timeout

    async def _post(self, bot_token: str, method: str, data: dict) -> object:
        url = f"https://api.telegram.org/bot{bot_token}/{method}"
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            response = await client.post(url, json=data)
            response.raise_for_status()
            body = response.json()
        if not body.get("ok"):
            raise PaymentError(str(body.get("description") or f"{method} failed"))
        return body.get("result")

    async def create_invoice_link(
        self,
        bot_token: str,
        *,
        title: str,
        description: str,
        payload: str,
        stars: int,
    ) -> str:
        result = await self._post(
            bot_token,
            "createInvoiceLink",
            {
                "title": title,
                "description": description,
                "payload": payload,
                "provider_token": "",
                "currency": "XTR",
                "prices": [{"label": title, "amount": stars}],
            },
        )
        if not isinstance(result, str) or not result:
            raise PaymentError("Empty invoice link")
        return result

    async def answer_pre_checkout_query(
        self,
        bot_token: str,
        pre_checkout_query_id: str,
        *,
        ok: bool,
        error_message: str | None = None,
    ) -> None:
        data: dict[str, object] = {"pre_checkout_query_id": pre_checkout_query_id, "ok": ok}
        if not ok and error_message:
            data["error_message"] = error_message
        await self._post(bot_token, "answerPreCheckoutQuery", data)

    async def refund_star_payment(
        self,
        bot_token: str,
        *,
        user_id: int,
        telegram_payment_charge_id: str,
    ) -> None:
        await self._post(
            bot_token,
            "refundStarPayment",
            {
                "user_id": user_id,
                "telegram_payment_charge_id": telegram_payment_charge_id,
            },
        )

    async def answer_inline_query(
        self,
        bot_token: str,
        inline_query_id: str,
        *,
        results: list[dict],
        cache_time: int = 300,
    ) -> None:
        await self._post(
            bot_token,
            "answerInlineQuery",
            {
                "inline_query_id": inline_query_id,
                "results": results,
                "cache_time": cache_time,
                "is_personal": False,
            },
        )


def stars_enabled(settings: Settings) -> bool:
    return bool(settings.telegram_bot_token and settings.telegram_webhook_secret)


async def create_stars_invoice(
    sessions: async_sessionmaker[AsyncSession],
    bot_client: TelegramBotClient,
    settings: Settings,
    user: TelegramUser,
    *,
    pack_id: str | None = None,
    credits_amount: int | None = None,
) -> InvoiceResponse:
    if credits_amount is not None:
        if not (MIN_PURCHASE_CREDITS <= credits_amount <= MAX_PURCHASE_CREDITS):
            raise ValueError("invalid_pack")
        stars = credits_amount * max(1, settings.stars_per_credit)
        pack = StarPackOut(
            id=f"custom_{credits_amount}",
            credits=credits_amount,
            stars=stars,
            title=_credits_title(credits_amount),
        )
    else:
        pack = STAR_PACKS_BY_ID.get(pack_id or "")
        if pack is None:
            raise ValueError("invalid_pack")
    payment_id = uuid.uuid4()
    payload = f"credits:{pack.id}:{payment_id.hex}"
    invoice_url = await bot_client.create_invoice_link(
        settings.telegram_bot_token,
        title=pack.title,
        description=f"Папаўненне балансу Крыніцы (+{pack.title})",
        payload=payload,
        stars=pack.stars,
    )
    async with sessions() as session, session.begin():
        session.add(
            StarPayment(
                id=payment_id,
                telegram_user_id=user.id,
                pack_id=pack.id,
                payload=payload,
                credits_amount=pack.credits,
                stars_amount=pack.stars,
                status="pending",
            )
        )
    return InvoiceResponse(invoice_url=invoice_url, payment_id=str(payment_id), pack=pack)


def _valid_positive_int(value: object) -> int | None:
    if isinstance(value, int) and not isinstance(value, bool) and value > 0:
        return value
    return None


async def handle_pre_checkout(
    session: AsyncSession,
    bot_client: TelegramBotClient,
    settings: Settings,
    query: dict,
) -> None:
    query_id = str(query.get("id") or "")
    if not query_id:
        return
    payload = str(query.get("invoice_payload") or "")
    currency = str(query.get("currency") or "")
    total_amount = _valid_positive_int(query.get("total_amount"))
    from_id = _valid_positive_int((query.get("from") or {}).get("id"))

    row = (
        await session.execute(
            text(
                "SELECT telegram_user_id, stars_amount, status "
                "FROM star_payments WHERE payload = :payload"
            ),
            {"payload": payload},
        )
    ).one_or_none()

    ok = (
        row is not None
        and row.status == "pending"
        and currency == "XTR"
        and total_amount == row.stars_amount
        and from_id == row.telegram_user_id
    )
    await bot_client.answer_pre_checkout_query(
        settings.telegram_bot_token,
        query_id,
        ok=ok,
        error_message=None if ok else "Плацёж не знойдзены або несапраўдны.",
    )


async def handle_successful_payment(
    session: AsyncSession,
    *,
    tg_user_id: int,
    payment_info: dict,
) -> bool:
    payload = str(payment_info.get("invoice_payload") or "")
    charge_id = str(payment_info.get("telegram_payment_charge_id") or "")
    currency = str(payment_info.get("currency") or "")
    total_amount = _valid_positive_int(payment_info.get("total_amount"))
    if not payload or not charge_id or currency != "XTR" or total_amount is None:
        return False

    row = (
        await session.execute(
            text(
                "UPDATE star_payments "
                "SET status = 'paid', "
                "    telegram_payment_charge_id = :charge_id, "
                "    paid_at = now() "
                "WHERE payload = :payload "
                "  AND telegram_user_id = :tg_id "
                "  AND stars_amount = :amount "
                "  AND status = 'pending' "
                "RETURNING credits_amount"
            ),
            {
                "charge_id": charge_id,
                "payload": payload,
                "tg_id": tg_user_id,
                "amount": total_amount,
            },
        )
    ).one_or_none()
    if row is None:
        return False

    await credits.add_paid(session, tg_user_id, row.credits_amount)
    await credits.log_event(
        session,
        subject=f"tg:{tg_user_id}",
        telegram_user_id=tg_user_id,
        kind="purchase",
        bucket="paid",
        delta=row.credits_amount,
        action="stars_purchase",
        ref=charge_id,
    )
    return True
