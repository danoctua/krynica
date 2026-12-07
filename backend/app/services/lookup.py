"""The deterministic dictionary check (ARCHITECTURE §7, steps 1-8)."""

import re
import unicodedata
from collections.abc import Iterable
from urllib.parse import quote

from sqlalchemy import any_, bindparam, case, func, literal, or_, select, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.types import Text

from app.core.lang import hint
from app.core.normalize import InvalidWord, loose, normalize_phrase
from app.models import AiCache, DatasetMeta, Lemma, LemmaLink, Source, Translation, Wordform
from app.schemas import (
    AiCachedSummary,
    AutocompleteItem,
    BeResult,
    Bridge,
    CheckResponse,
    Definition,
    FormItem,
    Gloss,
    Mode,
    RuClassical,
    RuOfficial,
    RuResult,
    SourceRef,
    StandardStatus,
    Suggestion,
)
from app.services.russian import ru_lemmas
from app.sources import ORDER, TARASK_URL

MAX_RESULTS = 6
MAX_SUGGESTIONS = 5
MAX_FORMS = 120
TRIGRAM_THRESHOLD = 0.35
ALPHABET = "абвгдеёжзійклмнопрстуўфхцчшыьэюя'"
CONFUSABLE = ("аоэея", "еёо", "іыи", "уўв", "гґх")
SILENT = "ь'"
POS_ORDER = ["noun", "verb", "adjective", "adverb", "pronoun", "numeral", "participle"]

Registry = dict[str, tuple[int, str, str, str]]
_source_cache: dict[str, Registry] = {}

VERBUM_ARTICLE_SLUGS = {
    "tsblm2022": "tsblm2022",
    "rbs10": "rbs10",
    "esbm": "esbm",
}
VERBUM_SEARCH_SLUGS = {
    "tsblm1996": "tsblm",
    "tsbm1984": "tsbm",
    "brs": "brs",
    "krapivabr2012": "brs",
    "krapivarb2012": "rbs10",
}
VERBUM_FALLBACK_SOURCES = {
    "sbm2012",
    "piskunou2012",
    "biryla1987",
}


def source_url(source_id: str, word: str) -> str:
    encoded = quote(word)
    if slug := VERBUM_ARTICLE_SLUGS.get(source_id):
        return f"https://verbum.by/{slug}/{encoded}"
    if slug := VERBUM_SEARCH_SLUGS.get(source_id):
        return f"https://verbum.by/{slug}?q={encoded}"
    if source_id in VERBUM_FALLBACK_SOURCES:
        return f"https://verbum.by/?q={encoded}"
    if source_id == "tarask2005":
        return TARASK_URL
    return f"https://verbum.by/grammardb/{encoded}"


def text_array(values: Iterable[str]):
    """`column == any_(...)` with one bound array parameter."""
    return any_(literal(list(values), ARRAY(Text)))


def edits(key: str) -> dict[str, int]:
    """Strings one edit away from the key, mapped to 0 for a likely slip and 1 otherwise.

    Likely slips are confused letters (such as а/о or і/ы) and a missing or extra
    soft sign or apostrophe.
    """
    found: dict[str, int] = {}

    def add(word: str, cost: int) -> None:
        if word != key and re.search(r"[а-яёіў]", word):
            found[word] = min(cost, found.get(word, cost))

    for i in range(len(key) + 1):
        head, tail = key[:i], key[i:]
        for letter in ALPHABET:
            add(head + letter + tail, int(letter not in SILENT))
            if tail:
                confused = any(letter in group and tail[0] in group for group in CONFUSABLE)
                add(head + letter + tail[1:], int(not confused))
        if tail:
            add(head + tail[1:], int(tail[0] not in SILENT))
        if len(tail) > 1:
            add(head + tail[1] + tail[0] + tail[2:], 1)
    return found


async def dataset_version(session: AsyncSession) -> str:
    value = await session.scalar(select(DatasetMeta.value).where(DatasetMeta.key == "version"))
    return value or "empty"


async def source_registry(session: AsyncSession, version: str) -> Registry:
    """source id -> (display order, short label, category, title), cached per dataset version."""
    if version not in _source_cache:
        columns = (Source.id, Source.short, Source.category, Source.title)
        rows = (await session.execute(select(*columns))).all()
        registry = {r.id: (ORDER.get(r.id, len(ORDER)), r.short, r.category, r.title) for r in rows}
        _source_cache.clear()
        _source_cache[version] = registry
    return _source_cache[version]


# -- Belarusian ---------------------------------------------------------------

Match = tuple[Lemma, set[str]]  # lemma row, standards of the matched form (empty = lemma match)


async def find_lemmas(session: AsyncSession, key: str) -> tuple[list[Match], bool]:
    """Exact lemma, then wordform, then both again ignoring ё. Returns (matches, via_form)."""
    for column_lemma, column_form, value in (
        (Lemma.lemma_normalized, Wordform.form_normalized, key),
        (
            func.translate(Lemma.lemma_normalized, "ё", "е"),
            func.translate(Wordform.form_normalized, "ё", "е"),
            loose(key),
        ),
    ):
        lemmas = (
            await session.scalars(
                select(Lemma).where(column_lemma == value, Lemma.lang == "be").limit(40)
            )
        ).all()
        if lemmas:
            matches: dict[int, Match] = {lemma.id: (lemma, set()) for lemma in lemmas}
            has_official = any(
                (r.in_official or r.official_legacy) and not unmarked(r) for r in lemmas
            )
            has_classical = any(r.in_classical for r in lemmas)
            missing_standards: set[str] = set()
            if not has_official:
                missing_standards.update({"official", "nonstandard"})
            if not has_classical:
                missing_standards.add("classical")
            if missing_standards:
                rows = (
                    await session.execute(
                        select(Lemma, Wordform.standard)
                        .join(Wordform, Wordform.lemma_id == Lemma.id)
                        .where(
                            column_form == value,
                            Wordform.standard.in_(missing_standards),
                            Lemma.id.notin_(list(matches.keys())),
                        )
                        .limit(120)
                    )
                ).all()
                for lemma, standard in rows:
                    matches.setdefault(lemma.id, (lemma, set()))[1].add(standard)
            matched_list = list(matches.values())
            return matched_list, any(bool(s) for _, s in matched_list)
        rows = (
            await session.execute(
                select(Lemma, Wordform.standard)
                .join(Wordform, Wordform.lemma_id == Lemma.id)
                .where(column_form == value)
                .limit(120)
            )
        ).all()
        if rows:
            matches: dict[int, Match] = {}
            for lemma, standard in rows:
                matches.setdefault(lemma.id, (lemma, set()))[1].add(standard)
            return list(matches.values()), True
    return [], False


def unmarked(lemma: Lemma) -> bool:
    return any(entry.get("unmarked") for entry in lemma.sources_json)


def official_status(lemma_rows: list[Lemma], standards: set[str], has_nonstandard: bool) -> str:
    if all(unmarked(r) for r in lemma_rows):
        # No orthography is stated for the word: not confirmed, but not marked as wrong either.
        return "no"
    in_official = any(r.in_official for r in lemma_rows)
    legacy = any(r.official_legacy for r in lemma_rows)
    if standards and "official" not in standards and "nonstandard" in standards:
        # The matched form itself is not normative, whatever the lemma's status.
        return "legacy" if legacy and not in_official else "nonstandard"
    if in_official:
        return "yes"
    if legacy:
        return "legacy"
    return "nonstandard" if has_nonstandard else "no"


async def find_bridge(session: AsyncSession, rows: list[Lemma]) -> Bridge | None:
    in_official = any(r.in_official for r in rows)
    in_classical = any(r.in_classical for r in rows)
    if in_official == in_classical:
        return None
    ids = [r.id for r in rows]
    if in_official:
        source, target, to = LemmaLink.official_lemma_id, LemmaLink.classical_lemma_id, "classical"
    else:
        source, target, to = LemmaLink.classical_lemma_id, LemmaLink.official_lemma_id, "official"
    targets = (
        await session.scalars(
            select(Lemma).join(LemmaLink, target == Lemma.id).where(source.in_(ids)).limit(20)
        )
    ).all()
    # The classical list spells some words with ґ that the converter leaves as г.
    plain = [r.lemma_normalized.replace("ґ", "г") for r in rows if "ґ" in r.lemma_normalized]
    if not targets and plain and to == "official":
        query = select(Lemma).where(
            Lemma.lang == "be", Lemma.in_official, Lemma.lemma_normalized.in_(plain)
        )
        targets = (await session.scalars(query.limit(20))).all()
    if not targets:
        return None
    pos = {r.pos for r in rows}
    own = {r.lemma_normalized for r in rows}
    best = min(
        targets,
        key=lambda t: (
            t.lemma_normalized in own,
            t.pos not in pos,
            -len(t.sources_json),
            t.lemma_normalized,
        ),
    )
    return Bridge(to_standard=to, lemma=best.lemma_display, key=best.lemma_normalized)


async def be_results(session: AsyncSession, key: str, registry: Registry) -> list[BeResult]:
    matches, _ = await find_lemmas(session, key)
    if not matches:
        return []

    # Homonym rows that look identical to a reader are shown as one card.
    groups: dict[tuple[str, str | None], list[Match]] = {}
    for lemma, standards in matches:
        groups.setdefault((lemma.lemma_display.lower(), lemma.pos), []).append((lemma, standards))

    def rank(group: list[Match]):
        rows = [m[0] for m in group]
        standards = set().union(*(m[1] for m in group))
        return (
            bool(standards) and standards <= {"nonstandard"},
            not any(r.in_official for r in rows),
            not any(r.in_classical for r in rows),
            rows[0].pos == "proper",
            POS_ORDER.index(rows[0].pos) if rows[0].pos in POS_ORDER else len(POS_ORDER),
            -max(len(r.sources_json) for r in rows),
            min(r.id for r in rows),
        )

    results = []
    for group in sorted(groups.values(), key=rank)[:MAX_RESULTS]:
        rows = sorted((m[0] for m in group), key=lambda r: (not r.in_official, r.id))
        standards = set().union(*(m[1] for m in group))
        ids = [r.id for r in rows]
        form_rows = (
            await session.execute(
                select(
                    Wordform.form_normalized,
                    Wordform.form_display,
                    Wordform.tag,
                    Wordform.standard,
                )
                .where(Wordform.lemma_id.in_(ids))
                .order_by(Wordform.standard.desc(), Wordform.form_normalized)
                .limit(400)
            )
        ).all()
        group_via_form = bool(standards)
        official = official_status(
            rows, standards, any(f.standard == "nonstandard" for f in form_rows)
        )
        in_classical = any(r.in_classical for r in rows)

        entries = [entry for r in rows for entry in r.sources_json]
        refs: dict[str, dict[str, SourceRef]] = {"official": {}, "classical": {}}
        for entry in sorted(entries, key=lambda e: registry.get(e["source"], (999,))[0]):
            if (
                "gloss" in entry
                or "definition" in entry
                or "etymology" in entry
                or entry["source"] not in registry
            ):
                continue
            _, short, category, title = registry[entry["source"]]
            if category in refs:
                ref = SourceRef(
                    id=entry["source"],
                    short=short,
                    title=title,
                    url=source_url(entry["source"], rows[0].lemma_normalized),
                )
                refs[category].setdefault(short, ref)
        gloss = next((e for e in entries if "gloss" in e), None)
        defn = next((e for e in entries if "definition" in e), None)
        note = next((e["note"] for e in entries if "note" in e), None)
        if all(unmarked(r) for r in rows):
            note = "unmarked"

        seen_forms: dict[tuple[str, str], tuple[str | None, str | None]] = {}
        for f in form_rows:
            seen_forms.setdefault((f.form_normalized, f.standard), (f.form_display, f.tag))
        results.append(
            BeResult(
                lemma=rows[0].lemma_display,
                key=rows[0].lemma_normalized,
                pos=rows[0].pos,
                matched_form=key if group_via_form else None,
                official=StandardStatus(
                    status=official,
                    sources=[] if official == "no" else list(refs["official"].values()),
                    form_found=not group_via_form or bool(standards & {"official", "nonstandard"}),
                ),
                classical=StandardStatus(
                    status="yes" if in_classical else "no",
                    sources=list(refs["classical"].values()) if in_classical else [],
                    form_found=not group_via_form or "classical" in standards,
                ),
                bridge=await find_bridge(session, rows),
                gloss=Gloss(ru=gloss["gloss"], source=registry.get("brs", (0, "БРС"))[1])
                if gloss
                else None,
                definition=Definition(
                    text=defn["definition"],
                    source=registry.get(defn["source"], (0, "ТСБЛМ-2022"))[1],
                    senses=list(defn.get("senses") or [defn["definition"]]),
                    examples=list(defn.get("examples") or [])[:2],
                )
                if defn
                else None,
                note=note,
                forms=[
                    FormItem(form=form, display=display, tag=tag, standard=standard)
                    for (form, standard), (display, tag) in seen_forms.items()
                ][:MAX_FORMS],
            )
        )
    return results


# -- Russian ------------------------------------------------------------------


async def ru_result(session: AsyncSession, key: str) -> RuResult | None:
    candidates = ru_lemmas(key)
    wanted = [loose(c) for c in candidates]
    rows = (
        await session.scalars(
            select(Lemma).where(
                func.translate(Lemma.lemma_normalized, "ё", "е") == text_array(wanted),
                Lemma.lang == "ru",
            )
        )
    ).all()
    if not rows:
        return None
    # The word as typed wins over its dictionary form; an exact ё spelling wins over е.
    ru = min(
        rows,
        key=lambda r: (
            wanted.index(loose(r.lemma_normalized)),
            r.lemma_normalized not in candidates,
            r.id,
        ),
    )
    translations = (
        await session.execute(
            select(Lemma, Source.short)
            .join(Translation, Translation.be_lemma_id == Lemma.id)
            .join(Source, Source.id == Translation.source_id)
            .where(Translation.ru_lemma_id == ru.id)
            .order_by(Translation.rank)
            .limit(12)
        )
    ).all()
    official: dict[str, RuOfficial] = {}
    classical: dict[str, RuClassical] = {}
    for lemma, short in translations:
        if lemma.in_official or lemma.official_legacy:
            official.setdefault(
                lemma.lemma_normalized,
                RuOfficial(lemma=lemma.lemma_display, key=lemma.lemma_normalized, source=short),
            )
        if lemma.in_classical:
            classical[lemma.lemma_normalized] = RuClassical(
                lemma=lemma.lemma_display, key=lemma.lemma_normalized, derived=False
            )
        elif bridge := await find_bridge(session, [lemma]):
            classical.setdefault(
                bridge.key, RuClassical(lemma=bridge.lemma, key=bridge.key, derived=True)
            )
    if not official and not classical:
        return None
    return RuResult(
        lemma=ru.lemma_display,
        key=ru.lemma_normalized,
        official=list(official.values()),
        classical=list(classical.values()),
    )


# -- Suggestions --------------------------------------------------------------


async def suggestions(session: AsyncSession, key: str, mode: Mode) -> list[Suggestion]:
    """Near misses: one-edit neighbours first, then trigram similarity."""
    near = edits(key)
    # lemma id -> sort key; lower is better
    scores: dict[int, tuple] = {}

    def offer(lemma_id: int, matched: str, similarity: float, via_form: bool) -> None:
        score = (
            matched not in near,
            via_form,
            near.get(matched, 1),
            -similarity,
            abs(len(matched) - len(key)),
        )
        if lemma_id not in scores or score < scores[lemma_id]:
            scores[lemma_id] = score

    lemma_similarity = func.similarity(Lemma.lemma_normalized, key)
    form_similarity = func.similarity(Wordform.form_normalized, key)
    close = text_array(near)
    for row in await session.execute(
        select(Lemma.id, Lemma.lemma_normalized, lemma_similarity).where(
            Lemma.lemma_normalized == close, Lemma.lang == "be"
        )
    ):
        offer(row[0], row[1], row[2], False)
    for row in await session.execute(
        select(Wordform.lemma_id, Wordform.form_normalized, form_similarity)
        .where(Wordform.form_normalized == close)
        .limit(200)
    ):
        offer(row[0], row[1], row[2], True)

    if len(scores) < MAX_SUGGESTIONS:
        await session.execute(text(f"SET LOCAL pg_trgm.similarity_threshold = {TRIGRAM_THRESHOLD}"))
        length_gap = func.abs(func.length(Lemma.lemma_normalized) - len(key))
        for row in await session.execute(
            select(Lemma.id, Lemma.lemma_normalized, lemma_similarity)
            .where(Lemma.lemma_normalized.op("%")(bindparam("key", key)), Lemma.lang == "be")
            .order_by(lemma_similarity.desc(), length_gap)
            .limit(20)
        ):
            offer(row[0], row[1], row[2], False)
    if len(scores) < MAX_SUGGESTIONS:
        form_gap = func.abs(func.length(Wordform.form_normalized) - len(key))
        for row in await session.execute(
            select(Wordform.lemma_id, Wordform.form_normalized, form_similarity)
            .where(Wordform.form_normalized.op("%")(bindparam("key", key)))
            .order_by(form_similarity.desc(), form_gap)
            .limit(40)
        ):
            offer(row[0], row[1], row[2], True)
    if not scores:
        return []

    best = sorted(scores, key=scores.__getitem__)[:60]
    lemmas = {
        lemma.id: lemma for lemma in await session.scalars(select(Lemma).where(Lemma.id.in_(best)))
    }
    found: dict[str, Suggestion] = {}
    for lemma_id in best:
        lemma = lemmas.get(lemma_id)
        if lemma is None or lemma.lang != "be" or lemma.lemma_normalized == key:
            continue
        # Only suggest words that a dictionary actually vouches for.
        if not (lemma.in_official or lemma.in_classical):
            continue
        existing = found.get(lemma.lemma_normalized)
        if existing:
            existing.official |= lemma.in_official
            existing.classical |= lemma.in_classical
        elif len(found) < MAX_SUGGESTIONS:
            found[lemma.lemma_normalized] = Suggestion(
                lemma=lemma.lemma_display,
                key=lemma.lemma_normalized,
                official=lemma.in_official,
                classical=lemma.in_classical,
            )
    result = list(found.values())
    if mode != "all":
        result.sort(key=lambda s: not getattr(s, mode))
    return result


# -- Autocomplete -------------------------------------------------------------


def _escape_like(prefix: str) -> str:
    return prefix.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def autocomplete(
    session: AsyncSession, raw_query: str, mode: Mode = "all", limit: int = 7
) -> list[AutocompleteItem]:
    try:
        key = normalize_phrase(raw_query)
    except InvalidWord:
        return []

    prefix = loose(key)
    pattern = f"{_escape_like(prefix)}%"
    loose_col = func.translate(Lemma.lemma_normalized, "ё", "е")

    filters = [
        loose_col.like(pattern, escape="\\"),
        or_(
            Lemma.lang == "ru",
            Lemma.in_official,
            Lemma.official_legacy,
            Lemma.in_classical,
        ),
    ]
    if mode == "official":
        filters.append(or_(Lemma.lang == "ru", Lemma.in_official, Lemma.official_legacy))
    elif mode == "classical":
        filters.append(or_(Lemma.lang == "ru", Lemma.in_classical))

    stmt = (
        select(Lemma)
        .where(*filters)
        .order_by(
            case((loose_col == prefix, 0), else_=1),
            case((Lemma.lang == "be", 0), else_=1),
            func.length(Lemma.lemma_normalized),
            Lemma.in_official.desc(),
            Lemma.lemma_normalized,
        )
        .limit(limit * 4)
    )
    rows = (await session.scalars(stmt)).all()
    items: dict[tuple[str, str], AutocompleteItem] = {}
    for row in rows:
        pair = (row.lemma_normalized, row.lang)
        existing = items.get(pair)
        if existing:
            existing.official |= row.in_official or row.official_legacy
            existing.classical |= row.in_classical
        elif len(items) < limit:
            items[pair] = AutocompleteItem(
                key=row.lemma_normalized,
                lemma=row.lemma_display,
                lang=row.lang,
                official=row.in_official or row.official_legacy,
                classical=row.in_classical,
            )
    return list(items.values())


# -- Whole check --------------------------------------------------------------


async def deterministic(
    session: AsyncSession, key: str, mode: Mode = "all"
) -> tuple[str, list[BeResult], RuResult | None, list[Suggestion]]:
    version = await dataset_version(session)
    registry = await source_registry(session, version)
    languages = hint(key)
    be = await be_results(session, key, registry) if "be" in languages else []
    ru = await ru_result(session, key) if "ru" in languages else None
    near = [] if be or ru else await suggestions(session, key, mode)
    return version, be, ru, near


async def cached_ai_summary(
    session: AsyncSession, key: str, prompt_version: str
) -> AiCachedSummary | None:
    cached = await session.get(AiCache, (key, prompt_version))
    if cached is None:
        return None
    data = cached.response_json
    suggestion = None
    for word in data.get("alternatives_official", []) + data.get("alternatives_classical", []):
        matches = await verify_word(session, word)
        if matches[1]:
            suggestion = word
            break
    return AiCachedSummary(
        likely_origin=data.get("likely_origin", "unknown"), suggestion=suggestion
    )


async def verify_word(
    session: AsyncSession, word: str, standard: str | None = None
) -> tuple[str | None, bool]:
    """(key, whether a dictionary of the given standard, or any, contains the word)."""
    try:
        key = normalize_phrase(word)
    except InvalidWord:
        return None, False
    standards = [standard] if standard else ["official", "classical"]
    lemma_flags = {"official": Lemma.in_official, "classical": Lemma.in_classical}
    for name in standards:
        as_lemma = select(Lemma.id).where(
            Lemma.lemma_normalized == key, Lemma.lang == "be", lemma_flags[name]
        )
        as_form = select(Wordform.lemma_id).where(
            Wordform.form_normalized == key, Wordform.standard == name
        )
        for query in (as_lemma, as_form):
            if await session.scalar(query.limit(1)) is not None:
                return key, True
    return key, False


async def verified_slouniki_context(
    session: AsyncSession,
    key: str,
    *,
    lemma: str | None = None,
    pos: str | None = None,
) -> tuple[str | None, list[str]]:
    """Return (first ЭСБМ etymology, deduped ТСБЛМ-2022 usage examples[:5]) for `key`."""
    matches, _ = await find_lemmas(session, key)
    if pos:
        pos_clean = pos.strip().lower()
        pos_matches = [pair for pair in matches if (pair[0].pos or "").lower() == pos_clean]
        if pos_matches:
            matches = pos_matches
    if lemma:
        lemma_clean = unicodedata.normalize("NFC", lemma).strip().lower()
        lemma_matches = [
            pair
            for pair in matches
            if unicodedata.normalize("NFC", pair[0].lemma_display).strip().lower() == lemma_clean
        ]
        if lemma_matches:
            matches = lemma_matches
    etymology: str | None = None
    examples: list[str] = []
    for lemma_row, _ in matches:
        for entry in lemma_row.sources_json:
            if etymology is None and isinstance(etym := entry.get("etymology"), str) and etym:
                etymology = etym
            for ex in entry.get("examples") or []:
                if isinstance(ex, str) and ex and ex not in examples:
                    examples.append(ex)
                    if len(examples) >= 5:
                        break
    return etymology, examples


async def check(
    session: AsyncSession, query: str, key: str, mode: Mode, prompt_version: str
) -> CheckResponse:
    version, be, ru, near = await deterministic(session, key, mode)
    return CheckResponse(
        query=query,
        key=key,
        dataset=version,
        be=be,
        ru=ru,
        suggestions=near,
        ai_cached=await cached_ai_summary(session, key, prompt_version),
    )
