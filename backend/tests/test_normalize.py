import json
from pathlib import Path

import pytest

from app.core.lang import hint
from app.core.normalize import (
    InvalidWord,
    grammardb_to_display,
    loose,
    normalize,
    normalize_phrase,
    strip_stress,
)

VECTORS = json.loads((Path(__file__).parent / "normalize_vectors.json").read_text())


@pytest.mark.parametrize("raw,expected", VECTORS["valid"])
def test_valid(raw, expected):
    assert normalize(raw) == expected


@pytest.mark.parametrize("raw", VECTORS["invalid"])
def test_invalid(raw):
    with pytest.raises(InvalidWord):
        normalize(raw)


@pytest.mark.parametrize("raw,expected", VECTORS["loose"])
def test_loose(raw, expected):
    assert loose(raw) == expected


def test_length_limits():
    assert normalize("а" * 48) == "а" * 48
    with pytest.raises(InvalidWord):
        normalize("а" * 49)


def test_grammardb_stress_and_apostrophe():
    assert grammardb_to_display("сне+г") == "сне́г"
    assert grammardb_to_display("сям'я+") == "сямʼя́"
    assert strip_stress(grammardb_to_display("ро+вар")) == "ровар"
    assert normalize_phrase("сям'я+") == "сям'я"


def test_phrase_allows_spaces():
    assert normalize_phrase("  Адно  і ") == "адно і"


@pytest.mark.parametrize(
    "key,expected",
    [
        ("інфармацыя", {"be"}),
        ("ўзор", {"be"}),
        ("сям'я", {"be"}),
        ("велосипед", {"ru"}),
        ("щука", {"ru"}),
        ("объект", {"ru"}),
        ("дом", {"be", "ru"}),
        ("снег", {"be", "ru"}),
    ],
)
def test_hint(key, expected):
    assert hint(key) == expected
