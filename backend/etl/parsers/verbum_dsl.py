"""Belarusian-Russian dictionary (brs.dsl, ABBYY DSL): headword -> short Russian gloss."""

import re
from collections.abc import Iterable, Iterator
from pathlib import Path

from app.core.normalize import strip_stress

MAX_GLOSS = 80

_STRESSED = re.compile(r"\[']|\[/']")
_HEADWORD_MARKUP = re.compile(r"\[c darkblue].*?\[/c]|\[c darkmagenta].*?\[/c]")
_BLOCKS = re.compile(r"\[(ex|i|lang)\b[^\]]*].*?\[/\1]")
_TAGS = re.compile(r"(?<!\\)\[[^\]]*]")
_PARENS = re.compile(r"\([^()]*\)")
_SENSE_NUMBER = re.compile(r"^\s*(?:\d+\s*[.)]|[а-я]\))\s*")
_LINE_LEVEL = re.compile(r"^\[m(\d)]")


def clean_sense(line: str) -> str:
    line = _STRESSED.sub("", line)
    line = _HEADWORD_MARKUP.sub("", line)
    line = _BLOCKS.sub("", _BLOCKS.sub("", line))
    line = _TAGS.sub("", line).replace("\\(", "(").replace("\\)", ")")
    line = line.replace("\\[", "[").replace("\\]", "]")
    while True:
        line, count = _PARENS.subn("", line)
        if not count:
            break
    line = _SENSE_NUMBER.sub("", line.strip()).split(";")[0]
    # Drop inflection tails such as "-ту".
    line = " ".join(w for w in strip_stress(line).split() if not w.startswith("-"))
    line = re.sub(r"\s+([,.:])", r"\1", line).strip(" ,.:—–-")
    if len(line) > MAX_GLOSS:
        head = line[:MAX_GLOSS]
        line = head.rsplit(",", 1)[0] if "," in head else head.rsplit(" ", 1)[0]
    return line if re.search(r"[а-яё]", line, re.I) else ""


def gloss_of(body: list[str]) -> str:
    """First sense: text after the headword, else the first usable `[m2]` line."""
    for line in body:
        level = _LINE_LEVEL.match(line)
        if not level or level[1] not in "12" or "◊" in line or "○" in line or "\\~" in line:
            continue
        if gloss := clean_sense(line):
            return gloss
    return ""


def parse_lines(lines: Iterable[str]) -> Iterator[tuple[str, str]]:
    headwords: list[str] = []
    body: list[str] = []

    def flush():
        if headwords and body and (gloss := gloss_of(body)):
            for headword in headwords:
                yield headword, gloss

    for raw in lines:
        line = raw.rstrip("\r\n")
        if not line.strip() or line.startswith("#"):
            continue
        if line[0] in " \t":
            body.append(line.strip())
            continue
        if body:
            yield from flush()
            headwords, body = [], []
        headwords.append(line.replace("\\(", "(").replace("\\)", ")").strip())
    yield from flush()


def parse_file(path: Path) -> Iterator[tuple[str, str]]:
    with path.open(encoding="utf-8-sig") as handle:
        yield from parse_lines(handle)
