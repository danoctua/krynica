"""Russian-Belarusian dictionary (rbs10.html): headword -> candidate Belarusian equivalents.

Only equivalents are extracted. Examples and full articles are never stored.
"""

import html
import re
from collections.abc import Iterator
from pathlib import Path

from app.core.normalize import strip_stress

_ARTICLE_SPLIT = re.compile(r"<hr\s*/?>")
_PARAGRAPH = re.compile(r"<p(?P<attrs>[^>]*)>(?P<body>.*?)</p>", re.S)
_HEADWORD = re.compile(r'<b class="hw"[^>]*>(.*?)</b>', re.S)
_DELETED = re.compile(r"<del>.*?</del>", re.S)
# A genitive or other case form given after its label is not a translation.
_CASE_FORM = re.compile(
    r"<i>(?:\s*<v-abbr>)?\s*(?:род|вин|дат|твор|тв|предл)\.(?:\s*</v-abbr>)?\s*</i>\s*[^,;<]*"
)
_DROP = re.compile(r"<(a|b|i|sup|v-trx)\b[^>]*>.*?</\1>", re.S)
_TAG = re.compile(r"<[^>]+>")
_PARENS = re.compile(r"\([^()]*\)")
_SPLIT = re.compile(r"[;,]|\s/\s")


def _candidates(fragment: str) -> list[str]:
    fragment = _CASE_FORM.sub("", fragment)
    # Nested tags: remove the outer element first, then anything left over.
    fragment = _DROP.sub(" ", _DROP.sub(" ", fragment))
    text = html.unescape(_TAG.sub("", fragment))
    while True:
        text, count = _PARENS.subn(" ", text)
        if not count:
            break
    found = []
    for segment in _SPLIT.split(text):
        word = " ".join(segment.replace("(", " ").replace(")", " ").split()).strip(' .!?:«»"')
        if not word or word.startswith("-") or word.endswith("-") or "◊" in word:
            continue
        found.append(strip_stress(word))
    return found


def parse_article(article: str) -> tuple[str, list[str]] | None:
    article = _DELETED.sub("", article)
    headword = None
    candidates: list[str] = []
    for match in _PARAGRAPH.finditer(article):
        attrs, body = match["attrs"], match["body"]
        if _TAG.sub("", body).strip().startswith("◊"):
            break
        if headword is None:
            if not (hw := _HEADWORD.search(body)):
                continue
            headword = html.unescape(_TAG.sub("", hw[1])).strip()
            candidates += _candidates(body[: hw.start()] + body[hw.end() :])
        elif 'class="ms-2"' in attrs:
            candidates += _candidates(body)
    if headword is None:
        return None
    return headword, list(dict.fromkeys(candidates))


def parse_text(text: str) -> Iterator[tuple[str, list[str]]]:
    for article in _ARTICLE_SPLIT.split(text):
        if parsed := parse_article(article):
            yield parsed


def parse_file(path: Path) -> Iterator[tuple[str, list[str]]]:
    yield from parse_text(path.read_text(encoding="utf-8-sig"))
