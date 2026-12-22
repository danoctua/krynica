"""Streaming parser for GrammarDB paradigm XML (PLAN.md §0.2)."""

from collections.abc import Iterator
from dataclasses import dataclass, field
from pathlib import Path

from lxml import etree


@dataclass(frozen=True)
class FormRec:
    text: str
    tag: str
    type: str | None
    pravapis: frozenset[str]  # effective: the form's own value, else the variant's
    slouniki: frozenset[str]


@dataclass(frozen=True)
class VariantRec:
    lemma: str
    pravapis: frozenset[str]
    regulation: str | None
    type: str | None
    slouniki: frozenset[str]
    forms: list[FormRec] = field(default_factory=list)


@dataclass(frozen=True)
class ParadigmRec:
    lemma: str
    pos: str | None
    variants: list[VariantRec]
    gender: str | None = None


GENDER = {
    "M": "m",
    "F": "f",
    "N": "n",
    "P": "p",
    "S": "c",
}


POS = {
    "N": "noun",
    "A": "adjective",
    "V": "verb",
    "P": "participle",
    "R": "adverb",
    "S": "pronoun",
    "M": "numeral",
    "C": "conjunction",
    "E": "particle",
    "I": "preposition",
    "W": "predicative",
    "Y": "interjection",
    "Z": "parenthetical",
}


def split_list(value: str | None) -> frozenset[str]:
    """`"A1957, A2008,A2008"` -> {"A1957", "A2008"}."""
    if not value:
        return frozenset()
    return frozenset(part.strip() for part in value.split(",") if part.strip())


def split_sources(value: str | None) -> frozenset[str]:
    """Source codes, with article indexes (`piskunou2012:179041`) removed."""
    return frozenset(code.split(":", 1)[0] for code in split_list(value))


def part_of_speech(tag: str | None) -> str | None:
    if not tag:
        return None
    if tag.startswith("NP"):
        return "proper"
    return POS.get(tag[0])


def noun_gender(tag: str | None) -> str | None:
    if tag and tag.startswith("N") and not tag.startswith("NP") and len(tag) >= 6:
        return GENDER.get(tag[5])
    return None


def parse_paradigm(element) -> ParadigmRec:
    variants = []
    tag = element.get("tag")
    for v in element.iterfind("Variant"):
        pravapis = split_list(v.get("pravapis"))
        forms = [
            FormRec(
                text=(f.text or "").strip(),
                tag=f.get("tag", ""),
                type=f.get("type"),
                pravapis=split_list(f.get("pravapis")) or pravapis,
                slouniki=split_sources(f.get("slouniki")),
            )
            for f in v.iterfind("Form")
            if (f.text or "").strip()
        ]
        variants.append(
            VariantRec(
                lemma=v.get("lemma") or element.get("lemma"),
                pravapis=pravapis,
                regulation=v.get("regulation") or element.get("regulation"),
                type=v.get("type") or element.get("type"),
                slouniki=split_sources(v.get("slouniki")),
                forms=forms,
            )
        )
        tag = tag or v.get("tag")
    return ParadigmRec(
        lemma=element.get("lemma"),
        pos=part_of_speech(tag),
        variants=variants,
        gender=noun_gender(tag),
    )


def parse_file(path: Path) -> Iterator[ParadigmRec]:
    context = etree.iterparse(str(path), events=("end",), tag="Paradigm", resolve_entities=False)
    for _, element in context:
        yield parse_paradigm(element)
        element.clear()
        while element.getprevious() is not None:
            del element.getparent()[0]


def parse_dir(path: Path) -> Iterator[ParadigmRec]:
    files = sorted(path.glob("*.xml"))
    if not files:
        raise FileNotFoundError(f"no GrammarDB XML files in {path}")
    for file in files:
        yield from parse_file(file)
