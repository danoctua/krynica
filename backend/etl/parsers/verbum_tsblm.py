"""Explanatory Belarusian dictionary (tsblm2022.html): headword -> short first-sense definition."""

import html
import re
from collections.abc import Iterable, Iterator
from pathlib import Path

from app.core.normalize import strip_stress

MAX_DEFINITION = 220

_HEADWORD_LINE = re.compile(r'<p><strong class="hw">([^<]+)</strong>', re.I)
_DEFINITION_LINE = re.compile(r'^<p class="ms-2">(.*)</p>$', re.I)
_TAG = re.compile(r"<[^>]+>")
_SENSE_PREFIX = re.compile(r"^\s*(?:[IVX]+\.\s*|\d+\s*[.)]\s*)")
_STRESS_CHAR = "\u0301"
_NON_ALPHA = re.compile(r"[^\w\s'ʼ-]", re.U)


def clean_definition(raw_html: str) -> str:
    text = _TAG.sub("", raw_html)
    text = html.unescape(text).replace(_STRESS_CHAR, "")
    text = _SENSE_PREFIX.sub("", text).strip()
    text = re.sub(r"\s+", " ", text)
    if not text or text.startswith("◊") or "—" in text[:18]:
        return ""
    if len(text) > MAX_DEFINITION:
        head = text[: MAX_DEFINITION - 1].rsplit(" ", 1)[0].rstrip(" ,;:")
        text = f"{head}…" if head else text[: MAX_DEFINITION - 1] + "…"
    return text if re.search(r"[а-яёіў]", text, re.I) else ""


def parse_lines(lines: Iterable[str]) -> Iterator[tuple[str, str]]:
    headword: str | None = None
    in_phraseology = False
    found_for_entry = False

    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line == "<hr/>":
            headword = None
            in_phraseology = False
            found_for_entry = False
            continue
        if m := _HEADWORD_LINE.search(line):
            raw_hw = html.unescape(m.group(1)).replace(_STRESS_CHAR, "").strip()
            headword = strip_stress(raw_hw)
            headword = _NON_ALPHA.sub("", headword).strip()
            in_phraseology = False
            found_for_entry = False
            continue
        if headword is None or found_for_entry:
            continue
        if "◊" in line or '<strong class="phr">' in line:
            in_phraseology = True
            continue
        if in_phraseology:
            continue
        if m := _DEFINITION_LINE.match(line):
            # Skip cross-reference-only stubs if a richer sense follows, else keep text.
            if defn := clean_definition(m.group(1)):
                yield headword, defn
                found_for_entry = True


def parse_file(path: Path) -> Iterator[tuple[str, str]]:
    with path.open(encoding="utf-8-sig") as handle:
        yield from parse_lines(handle)
