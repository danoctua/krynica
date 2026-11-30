"""Guess which language a normalised key can belong to."""


def hint(key: str) -> set[str]:
    if any(c in key for c in "іў'"):
        return {"be"}
    if any(c in key for c in "ищъ"):
        return {"ru"}
    return {"be", "ru"}
