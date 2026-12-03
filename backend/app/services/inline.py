"""Telegram Bot inline query formatting and response handling."""

import base64
import hashlib
import html
import logging
import re
from typing import Literal
from urllib.parse import quote

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.normalize import DISPLAY_APOSTROPHE, InvalidWord, normalize
from app.schemas import BeResult, CheckResponse
from app.services import lookup
from app.services.payments import TelegramBotClient
from app.settings import Settings

log = logging.getLogger("krynica.inline")

InlineMode = Literal["official", "classical"]

POS_LABELS: dict[str, str] = {
    "noun": "назоўнік",
    "proper": "уласнае імя",
    "adjective": "прыметнік",
    "verb": "дзеяслоў",
    "participle": "дзеепрыметнік",
    "adverb": "прыслоўе",
    "pronoun": "займеннік",
    "numeral": "лічэбнік",
    "conjunction": "злучнік",
    "particle": "часціца",
    "preposition": "прыназоўнік",
    "predicative": "прэдыкатыў",
    "interjection": "выклічнік",
    "parenthetical": "пабочнае слова",
}

STANDARD_LABELS: dict[InlineMode, str] = {
    "official": "Афіцыйны",
    "classical": "Клясычны",
}

EXISTS_SENTENCES: dict[InlineMode, str] = {
    "official": "Ёсць у афіцыйным правапісе.",
    "classical": "Ёсць у клясычным правапісе.",
}

MINI_APP_BUTTON_TEXT = "Адкрыць у Telegram"

_TRAILING_PUNCT = re.compile(r"[.,;:—–-]+$")


def _truncate(text: str, limit: int) -> str:
    clean = " ".join(text.split())
    if len(clean) <= limit:
        return clean
    chunk = clean[:limit]
    space = chunk.rfind(" ")
    if space > limit * 0.6:
        chunk = chunk[:space]
    chunk = _TRAILING_PUNCT.sub("", chunk).rstrip()
    return f"{chunk}…"


def _match_for_mode(data: CheckResponse, mode: InlineMode) -> BeResult | None:
    matches = [r for r in data.be if getattr(r, mode).status == "yes"]
    if not matches:
        return None
    for match in matches:
        if match.definition and match.definition.text:
            return match
    return matches[0]


def _missing_status_line(data: CheckResponse, mode: InlineMode) -> str:
    if mode == "official":
        if any(r.classical.status == "yes" for r in data.be):
            return "Ёсць у клясычным правапісе"
        return "Няма ў афіцыйным правапісе"
    if any(r.official.status == "yes" for r in data.be):
        return "Ёсць у афіцыйным правапісе"
    return "Няма ў клясычным правапісе"


def _encode_start_param(key: str, mode: InlineMode) -> str:
    return base64.urlsafe_b64encode(f"{mode}:{key}".encode()).rstrip(b"=").decode("ascii")


def _mini_app_url(bot_username: str, key: str, mode: InlineMode) -> str | None:
    username = bot_username.strip().lstrip("@")
    if not username:
        return None
    return f"https://t.me/{username}?startapp={_encode_start_param(key, mode)}"


def _format_item(
    data: CheckResponse,
    key: str,
    site_url: str,
    mode: InlineMode,
    bot_username: str = "",
) -> dict:
    digest = hashlib.sha256(key.encode("utf-8")).hexdigest()[:16]
    result_id = f"{mode}:{digest}"
    page_url = f"{site_url.rstrip('/')}/w/{quote(key, safe='')}?mode={mode}"

    matched = _match_for_mode(data, mode)
    headword = (matched.lemma if matched else key).replace("'", DISPLAY_APOSTROPHE)
    pos_label = POS_LABELS.get(matched.pos or "") if matched else None
    raw_def = (
        matched.definition.text
        if matched and matched.definition and matched.definition.text
        else None
    )
    definition = _truncate(raw_def, 240) if raw_def else None
    missing = None if matched else _missing_status_line(data, mode)
    label = STANDARD_LABELS[mode]

    title = f"✓ {headword} · {label}" if matched else f"✗ {headword} · {label}"
    if matched and raw_def:
        description = _truncate(raw_def, 120)
    elif matched:
        description = (
            f"{pos_label.capitalize()} · ёсць у слоўніку"
            if pos_label
            else "Ёсць у слоўніку"
        )
    else:
        description = missing or ""

    esc = lambda s: html.escape(s, quote=False)  # noqa: E731
    if matched and pos_label:
        header = f"<b>{esc(headword)}</b> ({esc(pos_label)})"
    else:
        header = f"<b>{esc(headword)}</b>"

    if matched and definition:
        body = esc(definition)
    elif matched:
        body = EXISTS_SENTENCES[mode]
    else:
        body = esc(missing or "")

    link = f'<a href="{html.escape(page_url, quote=True)}">Крыніца</a>'
    message_text = f"{header}\n{body}\n\n{link}"

    article: dict = {
        "type": "article",
        "id": result_id,
        "title": title,
        "description": description,
        "url": page_url,
        "input_message_content": {
            "message_text": message_text,
            "parse_mode": "HTML",
            "link_preview_options": {
                "is_disabled": False,
                "url": page_url,
                "prefer_large_media": True,
                "show_above_text": False,
            },
        },
    }
    if mini_app_url := _mini_app_url(bot_username, key, mode):
        article["reply_markup"] = {
            "inline_keyboard": [[{"text": MINI_APP_BUTTON_TEXT, "url": mini_app_url}]]
        }
    return article


def build_inline_results(
    data: CheckResponse,
    key: str,
    site_url: str,
    bot_username: str = "",
) -> list[dict]:
    """Build Official and Classical InlineQueryResultArticle options for a normalized word."""
    return [
        _format_item(data, key, site_url, "official", bot_username=bot_username),
        _format_item(data, key, site_url, "classical", bot_username=bot_username),
    ]


async def handle_inline_query(
    session: AsyncSession,
    bot_client: TelegramBotClient,
    settings: Settings,
    inline_query: dict,
) -> None:
    query_id = str(inline_query.get("id") or "")
    raw_query = str(inline_query.get("query") or "")
    if not query_id or not settings.telegram_bot_token:
        return

    try:
        key = normalize(raw_query)
    except InvalidWord:
        results: list[dict] = []
        cache_time = 60
    else:
        data = await lookup.check(
            session, raw_query.strip(), key, "all", settings.effective_prompt_version
        )
        results = build_inline_results(
            data, key, settings.site_url, bot_username=settings.telegram_bot_username
        )
        cache_time = 300

    try:
        await bot_client.answer_inline_query(
            settings.telegram_bot_token,
            query_id,
            results=results,
            cache_time=cache_time,
        )
    except Exception as exc:
        log.warning("answerInlineQuery failed: %s", type(exc).__name__)
