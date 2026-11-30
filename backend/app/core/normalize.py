"""Shared word normalisation. Imported by both the API and the ETL (ARCHITECTURE §4).

`frontend/src/lib/normalize.ts` is a port of this module; both are tested against
`tests/normalize_vectors.json`.
"""

import re
import unicodedata

APOSTROPHE = "'"
DISPLAY_APOSTROPHE = "ʼ"
STRESS = "́"
MAX_WORD = 48
MAX_PHRASE = 64

_STRESS_MARKS = {ord("́"): None, ord("̀"): None, ord("­"): None}
_APOSTROPHES = {ord(c): APOSTROPHE for c in "'’‘ʼʹ`´"}
_LOOKALIKES = str.maketrans("iaeocpxy", "іаеосрху")
_CYRILLIC = re.compile("[Ѐ-ӿ]")
_WORD = re.compile("[а-яёіўґ'-]+")
_PHRASE = re.compile("[а-яёіўґ'-]+(?: [а-яёіўґ'-]+)*")
_LETTER = re.compile("[а-яёіўґ]")


class InvalidWord(ValueError):
    pass


def strip_stress(text: str) -> str:
    """Remove combining stress marks without decomposing ё, й or ў."""
    decomposed = unicodedata.normalize("NFD", text)
    return unicodedata.normalize("NFC", decomposed.translate(_STRESS_MARKS))


def clean(text: str) -> str:
    """Steps 1-5 of the normalisation rules, without validating the result."""
    key = strip_stress(text.replace("+", STRESS)).strip().lower()
    key = key.translate(_APOSTROPHES)
    # NFC has already composed у + combining breve into ў.
    if _CYRILLIC.search(key):
        key = key.translate(_LOOKALIKES)
    return key


def _validate(key: str, pattern: re.Pattern, limit: int) -> str:
    if not 1 <= len(key) <= limit or not pattern.fullmatch(key) or not _LETTER.search(key):
        raise InvalidWord(key[:80])
    return key


def normalize(text: str) -> str:
    """Turn user input into the index key, or raise InvalidWord."""
    if "+" in text:
        raise InvalidWord(text[:80])
    return _validate(clean(text), _WORD, MAX_WORD)


def normalize_phrase(text: str) -> str:
    """Like normalize(), but for dictionary data: allows spaces and GrammarDB `+` stress."""
    return _validate(" ".join(clean(text).split()), _PHRASE, MAX_PHRASE)


def loose(key: str) -> str:
    return key.replace("ё", "е")


def grammardb_to_display(text: str) -> str:
    return unicodedata.normalize("NFC", text.replace("+", STRESS).replace("'", DISPLAY_APOSTROPHE))
