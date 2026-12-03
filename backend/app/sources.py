"""Dictionary registry (seeded into `sources`): titles, short labels, categories, licences."""

from dataclasses import dataclass

GRAMMARDB_URL = "https://github.com/Belarus/GrammarDB"
VERBUM_URL = "https://verbum.by"
TARASK_URL = "https://github.com/375gnu/spell-be-tarask"
GRAMMARDB_LICENSE = "CC BY-SA 4.0"
VERBUM_LICENSE = "verbum.by (ліцэнзія не пазначаная)"


@dataclass(frozen=True)
class SourceInfo:
    id: str
    title: str
    short: str
    category: str
    license: str
    url: str


def _grammardb(id: str, short: str, title: str) -> SourceInfo:
    return SourceInfo(id, title, short, "official", GRAMMARDB_LICENSE, GRAMMARDB_URL)


# Listed in display order.
SOURCES: list[SourceInfo] = [
    _grammardb("sbm2012", "СБМ-2012", "Слоўнік беларускай мовы (2012)"),
    _grammardb("tsblm1996", "ТСБЛМ", "Тлумачальны слоўнік беларускай літаратурнай мовы (1996)"),
    _grammardb("tsbm1984", "ТСБМ", "Тлумачальны слоўнік беларускай мовы (1974–1984)"),
    _grammardb("krapivabr2012", "БРС-2012", "Беларуска-рускі слоўнік, 4-е выданне (2012)"),
    _grammardb("krapivarb2012", "РБС-2012", "Руска-беларускі слоўнік, 10-е выданне (2012)"),
    _grammardb("nazounik2013", "Граматычны слоўнік", "Граматычны слоўнік назоўніка (2013)"),
    _grammardb("nazounik2008", "Граматычны слоўнік", "Граматычны слоўнік назоўніка (2008)"),
    _grammardb("dzsl2013", "Граматычны слоўнік", "Граматычны слоўнік дзеяслова (2013)"),
    _grammardb("dzsl2007", "Граматычны слоўнік", "Граматычны слоўнік дзеяслова (2007)"),
    _grammardb(
        "prym2013",
        "Граматычны слоўнік",
        "Граматычны слоўнік прыметніка, займенніка, лічэбніка, прыслоўя (2013)",
    ),
    _grammardb(
        "prym2009",
        "Граматычны слоўнік",
        "Граматычны слоўнік прыметніка, займенніка, лічэбніка, прыслоўя (2009)",
    ),
    _grammardb("piskunou2012", "Піскуноў", "Вялікі слоўнік беларускай мовы, Ф. Піскуноў (2012)"),
    _grammardb("biryla1987", "СБМ-1987", "Слоўнік беларускай мовы, пад рэд. М. Бірылы (1987)"),
    _grammardb("grammardb", "Граматычная база", "Граматычная база беларускай мовы (bnkorpus.info)"),
    SourceInfo(
        "tarask2005",
        "Клясычны правапіс (слоўнік праверкі правапісу, 2005)",
        "Клясычны (2005)",
        "classical",
        "CC BY-SA 3.0",
        TARASK_URL,
    ),
    SourceInfo(
        "rbs10",
        "Руска-беларускі слоўнік, 10-е выданне",
        "РБС",
        "ru_be",
        VERBUM_LICENSE,
        VERBUM_URL,
    ),
    SourceInfo(
        "brs",
        "Беларуска-рускі слоўнік, 4-е выданне (2012)",
        "БРС",
        "official",
        VERBUM_LICENSE,
        VERBUM_URL,
    ),
    SourceInfo(
        "tsblm2022",
        "Тлумачальны слоўнік беларускай літаратурнай мовы (2022)",
        "ТСБЛМ-2022",
        "official",
        VERBUM_LICENSE,
        VERBUM_URL,
    ),
    SourceInfo(
        "esbm",
        "Этымалагічны слоўнік беларускай мовы (1978–2017)",
        "ЭСБМ",
        "historical",
        VERBUM_LICENSE,
        VERBUM_URL,
    ),
]

BY_ID = {source.id: source for source in SOURCES}
ORDER = {source.id: index for index, source in enumerate(SOURCES)}
