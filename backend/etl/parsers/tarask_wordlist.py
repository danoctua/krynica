"""spell-be-tarask `wordlist`: one paradigm per line, the first item is the lemma."""

from collections.abc import Iterator
from pathlib import Path


def parse_line(line: str) -> tuple[str, list[str]] | None:
    items = [item.strip() for item in line.split(",") if item.strip()]
    if not items:
        return None
    return items[0], items


def parse_file(path: Path) -> Iterator[tuple[str, list[str]]]:
    with path.open(encoding="utf-8-sig") as handle:
        for line in handle:
            if parsed := parse_line(line):
                yield parsed
