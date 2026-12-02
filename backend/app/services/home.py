"""The home page: word of the day and popular searches. Days are UTC days."""

from datetime import UTC, date, datetime, timedelta

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.lang import hint
from app.schemas import BeResult, Popular, PopularWord, WordOfDay
from app.services import lookup
from app.services.credits import week_start
from app.services.visitors import visitor
from app.settings import Settings

# A word is not repeated within this many days.
REPEAT_AFTER = 365
# The main explanatory and spelling dictionaries of the official orthography.
CORE_DICTIONARIES = '[{"source":"tsbm1984"},{"source":"tsblm1996"},{"source":"sbm2012"}]'


def today() -> date:
    return datetime.now(UTC).date()


def _fold(expression: str) -> str:
    """Rough spelling shared by Belarusian and Russian, to spot words that are look-alikes."""
    folded = f"translate({expression}, 'оэёяеіиыуюўцщьъ''', 'аааааааааавтш')"
    return f"replace(replace({folded}, 'шч', 'ш'), 'дз', 'д')"


# Interesting words: in the main official dictionaries and unlike their Russian translation
# («каханне» for «любовь», not «парытэт» for «паритет»). About 2,800 in the full data.
_DISTINCT = f"""
  l.sources_json @> '{CORE_DICTIONARIES}'::jsonb
  AND g.gloss ~ '^[а-яё]+$'
  AND similarity({_fold("l.lemma_normalized")}, {_fold("lower(g.gloss)")}) < 0.1
  -- Adjectives made from nouns («ментузовы», «трусагадоўчы») make dull words of the day.
  AND NOT (l.pos = 'adjective' AND l.lemma_normalized ~ '(овы|авы|евы|ёвы|скі|цкі|ачы|ячы|чны)$')
"""

_WITH_DEFINITION = (
    _DISTINCT
    + "\n  AND EXISTS (SELECT 1 FROM jsonb_array_elements(l.sources_json) d WHERE d ? 'definition')"
)

_PICK = """
SELECT l.lemma_normalized FROM lemmas l
CROSS JOIN LATERAL (
  SELECT e->>'gloss' AS gloss FROM jsonb_array_elements(l.sources_json) e
  WHERE e ? 'gloss' LIMIT 1
) g
WHERE l.lang = 'be' AND l.in_official
  AND l.pos IN ('noun', 'verb', 'adjective', 'adverb')
  AND length(l.lemma_normalized) BETWEEN 4 AND 12
  AND {condition}
  AND l.lemma_normalized NOT IN (SELECT key FROM word_of_day WHERE day > :since)
ORDER BY random() LIMIT 1
"""


async def _pick(session: AsyncSession, day: date) -> str | None:
    since = day - timedelta(days=REPEAT_AFTER)
    # Prefer official words with a Belarusian definition, falling back when needed (e.g. sample DB).
    for condition in (_WITH_DEFINITION, _DISTINCT, "true"):
        key = await session.scalar(text(_PICK.format(condition=condition)), {"since": since})
        if key:
            return key
    return None


async def _result(session: AsyncSession, key: str) -> BeResult | None:
    registry = await lookup.source_registry(session, await lookup.dataset_version(session))
    results = await lookup.be_results(session, key, registry)
    return next((r for r in results if r.key == key and r.official.status == "yes"), None)


async def word_of_day(session: AsyncSession, day: date) -> WordOfDay | None:
    """The day's word, picked by the first request of the day. Call inside a transaction."""
    params = {"day": day}
    stored = await session.scalar(text("SELECT key FROM word_of_day WHERE day = :day"), params)
    if stored and (result := await _result(session, stored)):
        return WordOfDay(day=day, result=result)
    # None yet, or a dictionary reload removed the word: pick one.
    key = await _pick(session, day)
    if key is None:
        return None
    if stored:
        await session.execute(
            text("UPDATE word_of_day SET key = :key, picked_at = now() WHERE day = :day"),
            params | {"key": key},
        )
    else:
        # Concurrent first requests: the first insert wins and everyone reads it back.
        await session.execute(
            text("INSERT INTO word_of_day (day, key) VALUES (:day, :key) ON CONFLICT DO NOTHING"),
            params | {"key": key},
        )
    key = await session.scalar(text("SELECT key FROM word_of_day WHERE day = :day"), params)
    result = await _result(session, key)
    return WordOfDay(day=day, result=result) if result else None


async def hit_lemma(session: AsyncSession, key: str) -> tuple[str, str] | None:
    """(lemma key, lang) of what a search for `key` found, or None for a miss."""
    languages = hint(key)
    if "be" in languages:
        registry = await lookup.source_registry(session, await lookup.dataset_version(session))
        if results := await lookup.be_results(session, key, registry):
            return results[0].key, "be"
    if "ru" in languages and (ru := await lookup.ru_result(session, key)):
        return ru.key, "ru"
    return None


async def record_hit(
    session: AsyncSession, key: str, ip: str, settings: Settings, now: datetime
) -> bool:
    """Count a found word under its lemma, once per visitor per day. Call inside a transaction."""
    found = await hit_lemma(session, key)
    if found is None:
        return False
    # A weekly identity, so a visitor counts once however many days of the week they search.
    who = visitor(ip, settings.ip_hash_secret, f"hits:{week_start(now)}")
    await session.execute(
        text(
            "INSERT INTO search_hits (day, key, lang, visitor) VALUES (:day, :key, :lang, :who) "
            "ON CONFLICT DO NOTHING"
        ),
        {"day": now.date(), "key": found[0], "lang": found[1], "who": who},
    )
    return True


_TOP = text("""
SELECT h.key, h.lang FROM search_hits h
WHERE h.day > :since
  AND NOT EXISTS (SELECT 1 FROM hidden_words w WHERE w.key = h.key AND w.lang = h.lang)
GROUP BY h.key, h.lang
HAVING count(DISTINCT h.visitor) >= :min_visitors
ORDER BY count(DISTINCT h.visitor) DESC, max(h.day) DESC, h.key
LIMIT :limit
""")

_LEMMA = text("""
SELECT (array_agg(lemma_display ORDER BY in_official DESC, in_classical DESC, id))[1] AS lemma,
       bool_or(in_official) AS official, bool_or(in_classical) AS classical
FROM lemmas WHERE lemma_normalized = :key AND lang = :lang
""")


async def popular(session: AsyncSession, settings: Settings, day: date) -> Popular:
    since = day - timedelta(days=settings.popular_days)
    rows = await session.execute(
        _TOP,
        {
            "since": since,
            "min_visitors": settings.popular_min_visitors,
            # Spare rows for words a dictionary reload removed.
            "limit": settings.popular_size * 2,
        },
    )
    words = []
    for key, lang in rows.all():
        lemma = (await session.execute(_LEMMA, {"key": key, "lang": lang})).one()
        if lemma.lemma is None:
            continue
        russian = lang == "ru"
        words.append(
            PopularWord(
                lemma=lemma.lemma,
                key=key,
                lang=lang,
                official=bool(lemma.official) and not russian,
                classical=bool(lemma.classical) and not russian,
            )
        )
        if len(words) == settings.popular_size:
            break
    return Popular(days=settings.popular_days, words=words)
