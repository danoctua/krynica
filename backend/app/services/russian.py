"""Russian lemmatisation (D6)."""

from functools import lru_cache

import pymorphy3

_morph = pymorphy3.MorphAnalyzer(lang="ru")


@lru_cache(maxsize=10_000)
def ru_lemmas(key: str) -> tuple[str, ...]:
    """The key itself, then its dictionary forms if the analyser knows the word."""
    lemmas = [key]
    # Unknown words only get guesses by suffix, which would produce false matches.
    if _morph.word_is_known(key):
        lemmas += [parse.normal_form for parse in _morph.parse(key)]
    return tuple(dict.fromkeys(lemmas))
