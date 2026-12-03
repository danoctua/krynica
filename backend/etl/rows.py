"""Turn parsed source records into database rows (PLAN.md Phase 2 §4). No database access."""

import logging
from collections import Counter
from collections.abc import Iterable, Iterator
from dataclasses import dataclass, field

from app.core.normalize import InvalidWord, grammardb_to_display, normalize_phrase
from app.sources import BY_ID, ORDER
from etl.parsers.grammardb import ParadigmRec, VariantRec

log = logging.getLogger("etl.rows")

# Regulation marks that block a ✓. The others are allowed and shown with a note.
BLOCKED_REGULATION = {"mistake", "fantasy", "undesirable"}
NOTED_REGULATION = {"add", "limited", "rare", "rare_branch", "obscenism", "invective"}


@dataclass(slots=True)
class LemmaRow:
    id: int
    display: str
    key: str
    lang: str = "be"
    pos: str | None = None
    in_official: bool = False
    official_legacy: bool = False
    in_classical: bool = False
    sources: set[str] = field(default_factory=set)
    note: str | None = None
    # GrammarDB lists the word but states no orthography for it.
    unmarked: bool = False
    gloss: str | None = None
    definition: str | None = None
    examples: list[str] = field(default_factory=list)
    etymology: str | None = None

    def sources_json(self) -> list[dict]:
        entries = []
        for source in sorted(self.sources, key=lambda s: (ORDER.get(s, len(ORDER)), s)):
            entry = {"source": source}
            if source == "grammardb" and self.note:
                entry["note"] = self.note
            if source == "grammardb" and self.unmarked:
                entry["unmarked"] = True
            entries.append(entry)
        if self.gloss:
            entries.append({"source": "brs", "gloss": self.gloss})
        if self.definition:
            defn_entry: dict = {"source": "tsblm2022", "definition": self.definition}
            if self.examples:
                defn_entry["examples"] = self.examples
            entries.append(defn_entry)
        if self.etymology:
            entries.append({"source": "esbm", "etymology": self.etymology})
        return entries


Wordform = tuple[str, int, str, str | None]  # form_normalized, lemma_id, standard, tag


def is_blocked(variant: VariantRec) -> bool:
    return variant.regulation in BLOCKED_REGULATION or variant.type == "nonstandard"


def key_of(text: str) -> str | None:
    try:
        return normalize_phrase(text)
    except InvalidWord:
        return None


class Dataset:
    def __init__(self) -> None:
        self.lemmas: list[LemmaRow] = []
        self.be: dict[str, list[LemmaRow]] = {}
        self.stats: Counter[str] = Counter()
        # key -> (display, forms) from the classical word list
        self.classical: dict[str, tuple[str, set[str]]] = {}
        self._classical_used: set[str] = set()

    def _new_row(self, **values) -> LemmaRow:
        row = LemmaRow(id=len(self.lemmas) + 1, **values)
        self.lemmas.append(row)
        if row.lang == "be":
            self.be.setdefault(row.key, []).append(row)
        return row

    # -- classical word list (read first so its forms can join GrammarDB rows) --

    def add_classical(self, lines: Iterable[tuple[str, list[str]]]) -> None:
        for lemma, forms in lines:
            key = key_of(lemma)
            if key is None:
                self.stats["classical_skipped"] += 1
                continue
            _, known = self.classical.setdefault(key, (lemma, set()))
            known.update(k for form in forms if (k := key_of(form)))

    def _attach_classical(self, row: LemmaRow) -> Iterator[Wordform]:
        if row.key not in self.classical:
            return
        row.in_classical = True
        row.sources.add("tarask2005")
        self._classical_used.add(row.key)
        for form in self.classical[row.key][1]:
            yield form, row.id, "classical", None

    def finish_classical(self) -> Iterator[Wordform]:
        for key, (lemma, _) in self.classical.items():
            if key in self._classical_used:
                continue
            display = lemma.replace("'", "ʼ").replace("’", "ʼ")
            row = self._new_row(display=display, key=key)
            yield from self._attach_classical(row)

    # -- GrammarDB --

    def _group_variants(self, paradigm: ParadigmRec) -> dict[str, list[VariantRec]]:
        """One group per distinct variant lemma spelling.

        A spelling that is only nonstandard joins the paradigm's first standard spelling, so
        that it resolves as «ненарматыўная форма слова X» rather than as a word of its own.
        """
        groups: dict[str, list[VariantRec]] = {}
        for variant in paradigm.variants:
            key = key_of(variant.lemma)
            if key is None:
                self.stats["grammardb_lemma_skipped"] += 1
                continue
            groups.setdefault(key, []).append(variant)
        standard = [k for k, vs in groups.items() if not all(map(is_blocked, vs))]
        if standard:
            for key in [k for k in groups if k not in standard]:
                groups[standard[0]] += groups.pop(key)
        return groups

    def add_paradigm(self, paradigm: ParadigmRec) -> Iterator[Wordform]:
        for key, variants in self._group_variants(paradigm).items():
            forms: dict[tuple[str, str], str] = {}
            official: VariantRec | None = None
            legacy = False
            marked = False
            sources: set[str] = set()
            note = None
            for variant in variants:
                blocked = is_blocked(variant)
                spelling = key_of(variant.lemma)
                if spelling != key:
                    forms.setdefault((spelling, "nonstandard"), "")
                else:
                    if variant.regulation in NOTED_REGULATION:
                        note = note or variant.regulation
                    sources |= variant.slouniki
                for form in variant.forms:
                    form_key = key_of(form.text)
                    if form_key is None:
                        self.stats["grammardb_form_skipped"] += 1
                        continue
                    if spelling == key:
                        sources |= form.slouniki
                    usable = not blocked and form.type != "nonstandard"
                    marked = marked or bool(form.pravapis) or not usable
                    if usable and "A2008" in form.pravapis:
                        standard = "official"
                        official = official or variant
                    else:
                        standard = "nonstandard"
                        legacy = legacy or (usable and "A1957" in form.pravapis)
                    forms.setdefault((form_key, standard), form.tag)

            sources = {s for s in sources if s in BY_ID}
            if note or not sources or not marked:
                sources.add("grammardb")
            row = self._new_row(
                display=grammardb_to_display((official or variants[0]).lemma),
                key=key,
                pos=paradigm.pos,
                in_official=official is not None,
                official_legacy=official is None and legacy,
                sources=sources,
                note=note,
                unmarked=not marked,
            )
            for (form_key, standard), tag in forms.items():
                yield form_key, row.id, standard, tag or None
            yield from self._attach_classical(row)

    # -- verbum --

    def best_row(self, key: str) -> LemmaRow | None:
        rows = self.be.get(key)
        if not rows:
            return None
        return max(
            rows,
            key=lambda r: (r.in_official, r.pos != "proper", r.in_classical, len(r.sources), -r.id),
        )

    def add_glosses(self, entries: Iterable[tuple[str, str]]) -> None:
        seen: set[str] = set()
        for headword, gloss in entries:
            key = key_of(headword)
            if key is None or key in seen:
                continue
            seen.add(key)
            row = self.best_row(key)
            if row and (row.in_official or row.official_legacy):
                row.gloss = gloss
                self.stats["glosses"] += 1

    def add_definitions(
        self, entries: Iterable[tuple[str, str] | tuple[str, str, list[str]]]
    ) -> None:
        seen: set[str] = set()
        for item in entries:
            headword, definition = item[0], item[1]
            examples = item[2] if len(item) > 2 else []
            key = key_of(headword)
            if key is None or key in seen:
                continue
            seen.add(key)
            row = self.best_row(key)
            if row and (row.in_official or row.official_legacy):
                row.definition = definition
                row.examples = list(examples)[:5]
                self.stats["definitions"] += 1

    def add_etymologies(self, entries: Iterable[tuple[str, str]]) -> None:
        seen: set[str] = set()
        for headword, etymology in entries:
            key = key_of(headword)
            if key is None or key in seen:
                continue
            seen.add(key)
            row = self.best_row(key)
            if row and (row.in_official or row.official_legacy):
                row.etymology = etymology
                self.stats["etymologies"] += 1

    def add_translations(
        self, articles: Iterable[tuple[str, list[str]]]
    ) -> list[tuple[int, int, str, int]]:
        russian: dict[str, LemmaRow] = {}
        links: dict[int, dict[int, int]] = {}  # ru id -> {be id: rank}
        for headword, candidates in articles:
            ru_key = key_of(headword)
            if ru_key is None:
                self.stats["ru_headword_skipped"] += 1
                continue
            targets = [row for c in candidates if (k := key_of(c)) and (row := self.best_row(k))]
            if not targets:
                continue
            ru = russian.get(ru_key)
            if ru is None:
                ru = russian[ru_key] = self._new_row(
                    display=headword, key=ru_key, lang="ru", sources={"rbs10"}
                )
            known = links.setdefault(ru.id, {})
            for target in targets:
                known.setdefault(target.id, len(known) + 1)
        return [
            (ru_id, be_id, "rbs10", min(rank, 32767))
            for ru_id, targets in links.items()
            for be_id, rank in targets.items()
        ]

    # -- bridge --

    def official_keys(self) -> list[str]:
        return [k for k, rows in self.be.items() if any(r.in_official for r in rows)]

    def link_rows(self, pairs: Iterable[tuple[str, str]]) -> list[tuple[int, int, str]]:
        links: dict[tuple[int, int], None] = {}
        for official_key, classical_key in pairs:
            targets = [r for r in self.be.get(classical_key, []) if r.in_classical]
            for official in self.be.get(official_key, []):
                if not official.in_official:
                    continue
                same_pos = [t for t in targets if t.pos in (None, official.pos)]
                for target in same_pos or targets:
                    if target.id != official.id:
                        links[(official.id, target.id)] = None
        return [(o, c, "taraskevizer") for o, c in links]
