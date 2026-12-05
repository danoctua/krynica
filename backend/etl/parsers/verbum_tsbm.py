"""Explanatory Belarusian dictionary TSBM-1984 (tsbm.html): fallback definitions & examples."""

import html
import re
from collections.abc import Iterable, Iterator
from pathlib import Path

from app.core.normalize import strip_stress

MAX_DEFINITION = 220
MAX_EXAMPLE = 200
MAX_SENSES = 5
MAX_EXAMPLES = 5

_HEADWORD_LINE = re.compile(r'<strong class="hw"[^>]*>(.*?)</strong>', re.I)
_DEFINITION_LINE = re.compile(r'^<p class="ms-2">(.*)</p>$', re.I)
_EXAMPLE_WITH_AUTHOR = re.compile(
    r'<v-ex>(.*?)</v-ex>(?:\s*<i>\s*<span[^>]*>\s*<v-abbr>(.*?)</v-abbr>\s*</span>\s*</i>)?',
    re.I,
)
_TAG = re.compile(r"<[^>]+>")
_SENSE_PREFIX = re.compile(r"^\s*(?:[IVX]+\.\s*)?(?:\d+\s*[.)]\s*)?")
_STRESS_CHAR = "\u0301"
_NON_ALPHA = re.compile(r"[^\w\s'ʼ-]", re.U)


def _truncate(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    head = text[: limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:")
    return f"{head}…" if head else text[: limit - 1] + "…"


def _clean_text(raw_html: str) -> str:
    text = html.unescape(_TAG.sub("", raw_html)).replace("\xa0", " ").replace(_STRESS_CHAR, "")
    return re.sub(r"\s+", " ", text).strip()


def clean_definition(raw_html: str) -> str:
    before_example = raw_html.split("<v-ex", 1)[0].split("//", 1)[0]
    text = _clean_text(before_example)
    text = _SENSE_PREFIX.sub("", text).strip()
    if not text or text.startswith(("◊", "•", "□")):
        return ""
    if "—" in text[:18] and len(text.split()) <= 5:
        return ""
    # Skip bare grammatical subclass markers like "супраціўны." or "перах.".
    if len(text.split()) == 1 and text.endswith("."):
        return ""
    text = _truncate(text, MAX_DEFINITION)
    return text if re.search(r"[а-яёіў]", text, re.I) else ""


def clean_example(raw_html: str, author_html: str | None) -> str:
    body = _clean_text(raw_html).lstrip("□ ").strip()
    if "□" in body:
        # Take the substantive example / proverb fragment cleanly.
        parts = [p.strip() for p in body.split("□") if p.strip()]
        body = parts[-1] if parts else body
    if not body or not re.search(r"[а-яёіў]", body, re.I):
        return ""
    author = _clean_text(author_html or "").rstrip(".")
    if author:
        candidate = f"{body} — {author}."
        if len(candidate) <= MAX_EXAMPLE:
            return candidate
        body_limit = max(40, MAX_EXAMPLE - len(author) - 4)
        return f"{_truncate(body, body_limit)} — {author}."
    return _truncate(body, MAX_EXAMPLE)


def parse_full_entries(lines: Iterable[str]) -> Iterator[tuple[str, list[str], list[str]]]:
    """Yield (headword, senses, examples) per tsbm.html entry."""
    headword: str | None = None
    in_phraseology = False
    senses: list[str] = []
    examples: list[str] = []

    def flush() -> tuple[str, list[str], list[str]] | None:
        if headword and senses:
            return headword, senses[:MAX_SENSES], examples[:MAX_EXAMPLES]
        return None

    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line == "<hr/>":
            if entry := flush():
                yield entry
            headword = None
            in_phraseology = False
            senses = []
            examples = []
            continue
        if '<strong class="hw"' in line and (m := _HEADWORD_LINE.search(line)):
            if entry := flush():
                yield entry
            raw_hw = _clean_text(m.group(1))
            headword = _NON_ALPHA.sub("", strip_stress(raw_hw)).strip()
            in_phraseology = False
            senses = []
            examples = []
            continue
        if headword is None:
            continue
        if "•••" in line or "◊" in line or '<strong class="phr">' in line:
            in_phraseology = True
            continue
        if in_phraseology:
            continue
        if m := _DEFINITION_LINE.match(line):
            inner = m.group(1)
            if len(senses) < MAX_SENSES:
                if (defn := clean_definition(inner)) and defn not in senses:
                    senses.append(defn)
            if len(examples) < MAX_EXAMPLES:
                for ex_match in _EXAMPLE_WITH_AUTHOR.finditer(inner):
                    ex = clean_example(ex_match.group(1), ex_match.group(2))
                    if ex and ex not in examples:
                        examples.append(ex)
                        if len(examples) >= MAX_EXAMPLES:
                            break
    if entry := flush():
        yield entry


def parse_file_full_entries(path: Path) -> Iterator[tuple[str, list[str], list[str]]]:
    with path.open(encoding="utf-8-sig") as handle:
        yield from parse_full_entries(handle)
