"""Explanatory Belarusian dictionary (tsblm2022.html): headword -> definition & examples."""

import html
import re
from collections.abc import Iterable, Iterator
from pathlib import Path

from app.core.normalize import strip_stress

MAX_DEFINITION = 220
MAX_EXAMPLE = 180
MAX_SENSES = 5
MAX_EXAMPLES = 5

_HEADWORD_LINE = re.compile(r'<p><strong class="hw">([^<]+)</strong>', re.I)
_DEFINITION_LINE = re.compile(r'^<p class="ms-2">(.*)</p>$', re.I)
_EXAMPLE_TAG = re.compile(r"<v-ex>(.*?)</v-ex>", re.I)
_TAG = re.compile(r"<[^>]+>")
_SENSE_PREFIX = re.compile(r"^\s*(?:[IVX]+\.\s*|\d+\s*[.)]\s*)")
_STRESS_CHAR = "\u0301"
_NON_ALPHA = re.compile(r"[^\w\s'ʼ-]", re.U)


def _truncate(text: str, limit: int) -> str:
    if len(text) <= limit:
        return text
    head = text[: limit - 1].rsplit(" ", 1)[0].rstrip(" ,;:")
    return f"{head}…" if head else text[: limit - 1] + "…"


def clean_definition(raw_html: str) -> str:
    text = _TAG.sub("", raw_html)
    text = html.unescape(text).replace(_STRESS_CHAR, "")
    text = _SENSE_PREFIX.sub("", text).strip()
    text = re.sub(r"\s+", " ", text)
    if not text or text.startswith("◊") or "—" in text[:18]:
        return ""
    text = _truncate(text, MAX_DEFINITION)
    return text if re.search(r"[а-яёіў]", text, re.I) else ""


def clean_example(raw_html: str) -> str:
    text = _TAG.sub("", raw_html)
    text = html.unescape(text).replace(_STRESS_CHAR, "")
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return ""
    text = _truncate(text, MAX_EXAMPLE)
    return text if re.search(r"[а-яёіў]", text, re.I) else ""


def parse_full_entries(lines: Iterable[str]) -> Iterator[tuple[str, list[str], list[str]]]:
    """Yield (headword, senses, examples) per tsblm2022 entry."""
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
        if m := _HEADWORD_LINE.search(line):
            if entry := flush():
                yield entry
            raw_hw = html.unescape(m.group(1)).replace(_STRESS_CHAR, "").strip()
            headword = strip_stress(raw_hw)
            headword = _NON_ALPHA.sub("", headword).strip()
            in_phraseology = False
            senses = []
            examples = []
            continue
        if headword is None:
            continue
        if "◊" in line or '<strong class="phr">' in line:
            in_phraseology = True
            continue
        if in_phraseology:
            continue
        if len(senses) < MAX_SENSES and (m := _DEFINITION_LINE.match(line)):
            if (defn := clean_definition(m.group(1))) and defn not in senses:
                senses.append(defn)
            continue
        if len(examples) < MAX_EXAMPLES:
            for ex_match in _EXAMPLE_TAG.finditer(line):
                ex = clean_example(ex_match.group(1))
                if ex and ex not in examples:
                    examples.append(ex)
                    if len(examples) >= MAX_EXAMPLES:
                        break
    if entry := flush():
        yield entry


def parse_entries(lines: Iterable[str]) -> Iterator[tuple[str, str, list[str]]]:
    """Yield (headword, first_definition, examples) per tsblm2022 entry."""
    for headword, senses, examples in parse_full_entries(lines):
        yield headword, senses[0], examples


def parse_lines(lines: Iterable[str]) -> Iterator[tuple[str, str]]:
    for headword, definition, _ in parse_entries(lines):
        yield headword, definition


def parse_file_full_entries(path: Path) -> Iterator[tuple[str, list[str], list[str]]]:
    with path.open(encoding="utf-8-sig") as handle:
        yield from parse_full_entries(handle)


def parse_file_entries(path: Path) -> Iterator[tuple[str, str, list[str]]]:
    with path.open(encoding="utf-8-sig") as handle:
        yield from parse_entries(handle)


def parse_file(path: Path) -> Iterator[tuple[str, str]]:
    with path.open(encoding="utf-8-sig") as handle:
        yield from parse_lines(handle)
