"""Etymological dictionary of Belarusian (esbm.html): headword -> short article text."""

import html
import re
from collections.abc import Iterable, Iterator
from pathlib import Path

from app.core.normalize import strip_stress

MAX_ETYMOLOGY = 500

_HEADWORD = re.compile(r'<strong class="hw"[^>]*>([^<]+)</strong>', re.I)
_TAG = re.compile(r"<[^>]+>")
_STRESS_CHAR = "\u0301"
_NON_ALPHA = re.compile(r"[^\w\s'ʼ-]", re.U)
_LEADING_SEP = re.compile(r"^[\s,.:;—–-]+")


def _clean_text(entry_html: str) -> str:
    text = _TAG.sub("", entry_html)
    text = html.unescape(text).replace(_STRESS_CHAR, "")
    text = re.sub(r"\s+", " ", text).strip()
    if not text or not re.search(r"[а-яёіў]", text, re.I):
        return ""
    if len(text) > MAX_ETYMOLOGY:
        head = text[: MAX_ETYMOLOGY - 1].rsplit(" ", 1)[0].rstrip(" ,;:")
        text = f"{head}…" if head else text[: MAX_ETYMOLOGY - 1] + "…"
    return text


def parse_lines(lines: Iterable[str]) -> Iterator[tuple[str, str]]:
    chunks: list[str] = []

    def flush() -> tuple[str, str] | None:
        if not chunks:
            return None
        block = " ".join(chunks)
        m = _HEADWORD.search(block)
        if not m:
            return None
        raw_hw = html.unescape(m.group(1)).replace(_STRESS_CHAR, "").strip()
        if raw_hw.startswith("-"):
            return None
        headword = _NON_ALPHA.sub("", strip_stress(raw_hw)).strip()
        if not headword:
            return None
        body_html = block[m.end() :]
        cleaned = _LEADING_SEP.sub("", _clean_text(body_html)).strip()
        if not cleaned:
            return None
        return headword, cleaned

    for raw in lines:
        line = raw.strip()
        if not line:
            continue
        if line == "<hr/>":
            if parsed := flush():
                yield parsed
            chunks = []
            continue
        chunks.append(line)

    if parsed := flush():
        yield parsed


def parse_file(path: Path) -> Iterator[tuple[str, str]]:
    with path.open(encoding="utf-8-sig") as handle:
        yield from parse_lines(handle)
