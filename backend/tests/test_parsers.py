from lxml import etree

from etl.parsers import (
    grammardb,
    tarask_wordlist,
    verbum_dsl,
    verbum_esbm,
    verbum_rbs10,
    verbum_tsblm,
    verbum_tsbm,
)
from etl.rows import Dataset

RBS10 = """<style>.ms-2 {margin-left: 20px}</style>

<p><b class="hw" id="абажур">абажу́р</b> абажу́р, -ра <i><v-abbr>м.</v-abbr></i>;</p>
<hr/>
<p><b class="hw" id="вычертить">вы́чертить</b> <i><v-abbr>сов.</v-abbr></i> вы́чарціць, \
<i><v-abbr>мног.</v-abbr></i> павычэ́рчваць;</p>
<hr/>
<p><b class="hw" id="а-I">а</b><sup>I</sup> <i>союз</i></p>
<p class="ms-2"><b>1.</b> <i>(противительный)</i> а; <i>(но)</i> але; <i>(да)</i> ды;</p>
<p class="ms-3"><b>на горе́ дом, а под горо́й руче́й</b> на гары́ дом, а пад гаро́й руча́й;</p>
<p class="ms-2">◊</p>
<p class="ms-2">а то;</p>
<hr/>
<p><b class="hw" id="снег">снег</b> снег, <i><v-abbr>род.</v-abbr></i> сне́гу \
<i><v-abbr>м.</v-abbr></i>;</p>
<hr/>
<p><b class="hw" id="Абиссиния">Абисси́ния</b> Абісі́нія, -ніі <i><v-abbr>ж.</v-abbr></i>; \
<i><v-abbr>см.</v-abbr></i> <a href="#Эфиопия"><b>Эфио́пия</b></a>.</p>
"""


def test_rbs10_equivalents_skip_examples_forms_and_references():
    articles = dict(verbum_rbs10.parse_text(RBS10))
    assert articles["абажу́р"] == ["абажур"]
    assert articles["вы́чертить"] == ["вычарціць", "павычэрчваць"]
    assert articles["а"] == ["а", "але", "ды"]
    assert articles["снег"] == ["снег"]
    assert articles["Абисси́ния"] == ["Абісінія"]


DSL = """#NAME\t"test"

а
\t[m1][b][c darkblue]а[/c][/b]
\t[m2][b]1.[/b] [i][p]противит.[/p][/i] а, но;
\t[m3][ex]ён пайш[']о[/']ў, а мы застал[']і[/']ся[/ex] — он ушёл, а мы остались;
ровар
\t[m1][b][c darkblue]р[']о[/']вар[/c][/b] [i][p]м.[/p][/i] велосип[']е[/']д
снег
\t[m1][b][c darkblue]снег[/c][/b] ([i][p]род.[/p][/i] сн[']е[/']гу) [i][p]м.[/p][/i] снег;
\t[m2]◊ [b][lang id=1049][c steelblue]як с.[/c][/lang][/b] — как снег
"""


def test_dsl_gloss_is_first_sense_without_markup():
    glosses = dict(verbum_dsl.parse_lines(DSL.splitlines()))
    assert glosses == {"а": "а, но", "ровар": "велосипед", "снег": "снег"}


def test_dsl_gloss_is_cut_to_eighty_characters():
    line = "\t[m1]" + ", ".join(["слово"] * 30)
    ((_, gloss),) = verbum_dsl.parse_lines(["а", line])
    assert 0 < len(gloss) <= 80
    assert gloss.endswith("слово")


PARADIGM = """<Paradigm pdgId="1" lemma="аўдыясістэ+ма" tag="NCIINF2">
  <Variant id="a" lemma="аўдыясістэ+ма" slouniki="piskunou2012:18739" \
pravapis="A1957, A2008,A2008">
    <Form tag="NS" slouniki="sbm2012">аўдыясістэ+ма</Form>
    <Form tag="NP" pravapis="A1957">аўдыясістэ+мы</Form>
    <Form tag="GS" type="nonstandard">аўдыясістэ+мі</Form>
    <Form tag="DS" pravapis="">аўдыясістэ+ме</Form>
  </Variant>
  <Variant id="b" lemma="аўдыёсістэ+ма" pravapis="A1957">
    <Form tag="NS">аўдыёсістэ+ма</Form>
  </Variant>
</Paradigm>"""


def test_grammardb_inherits_and_splits_orthography():
    paradigm = grammardb.parse_paradigm(etree.fromstring(PARADIGM))
    assert paradigm.pos == "noun"
    assert paradigm.gender == "f"
    first, second = paradigm.variants
    assert first.pravapis == {"A1957", "A2008"}
    assert first.slouniki == {"piskunou2012"}
    assert [f.pravapis for f in first.forms] == [
        {"A1957", "A2008"},
        {"A1957"},
        {"A1957", "A2008"},
        {"A1957", "A2008"},
    ]
    assert second.forms[0].pravapis == {"A1957"}


def test_rows_split_variant_spellings_and_mark_legacy():
    data = Dataset()
    forms = list(data.add_paradigm(grammardb.parse_paradigm(etree.fromstring(PARADIGM))))
    current, legacy = data.lemmas
    assert current.in_official and not current.official_legacy
    assert {"source": "grammar", "gender": "f"} in current.sources_json()
    assert legacy.official_legacy and not legacy.in_official
    standards = {(f[0], f[2]) for f in forms}
    assert ("аўдыясістэма", "official") in standards
    assert ("аўдыясістэмы", "nonstandard") in standards  # pre-2008 form
    assert ("аўдыясістэмі", "nonstandard") in standards


def test_blocked_regulation_never_gets_a_tick():
    xml = PARADIGM.replace('tag="NCIINF2"', 'tag="NCIINF2" regulation="mistake"')
    data = Dataset()
    list(data.add_paradigm(grammardb.parse_paradigm(etree.fromstring(xml))))
    assert not any(r.in_official or r.official_legacy for r in data.lemmas)


def test_word_without_orthography_is_marked_so():
    xml = """<Paradigm pdgId="2" lemma="тэст" tag="R" regulation="add">
      <Variant id="a" lemma="тэст"><Form tag="P">тэст</Form></Variant></Paradigm>"""
    data = Dataset()
    list(data.add_paradigm(grammardb.parse_paradigm(etree.fromstring(xml))))
    (row,) = data.lemmas
    assert row.unmarked and not row.in_official
    assert {"source": "grammardb", "note": "add", "unmarked": True} in row.sources_json()


def test_tarask_line():
    assert tarask_wordlist.parse_line("сьнег, сьнегам, сьнегу\n") == (
        "сьнег",
        ["сьнег", "сьнегам", "сьнегу"],
    )
    assert tarask_wordlist.parse_line("\n") is None


def test_tsblm_parser():
    sample = [
        '<p><strong class="hw">ро́вар</strong>, -а, <i><v-abbr>м.</v-abbr></i></p>',
        '<p class="ms-2">Двухколавая машына для язды.</p>',
        '<p class="ms-4"><v-ex><i>Е́хаць на ро́вары.</i></v-ex></p>',
        "<p><v-abbr>◊</v-abbr></p>",
        '<p class="ms-2"><strong class="phr">На ровары</strong> — хутка.</p>',
        '<p class="ms-4"><v-ex><i>Ігнаруецца ў фразеалогіі.</i></v-ex></p>',
        "<hr/>",
        '<p><strong class="hw">снег</strong>, сне́гу, <i><v-abbr>м.</v-abbr></i></p>',
        '<p class="ms-2"><strong>1.</strong> Атмасферныя ападкі.</p>',
        '<p class="ms-4"><v-ex><i>Выпаў першы снег.</i></v-ex></p>',
        "<hr/>",
    ]
    assert list(verbum_tsblm.parse_lines(sample)) == [
        ("ровар", "Двухколавая машына для язды."),
        ("снег", "Атмасферныя ападкі."),
    ]
    assert list(verbum_tsblm.parse_entries(sample)) == [
        ("ровар", "Двухколавая машына для язды.", ["Ехаць на ровары."]),
        ("снег", "Атмасферныя ападкі.", ["Выпаў першы снег."]),
    ]


def test_esbm_parser():
    sample = [
        '<p class="ms-0"><strong class="hw" id="ba">-ба</strong> суфікс.</p>',
        "<hr/>",
        '<p class="ms-0"><strong class="hw" id="rovar">ро́вар</strong> <v-abbr>м.</v-abbr> '
        "Запазычана з <v-abbr>польск.</v-abbr> <i>rower</i>.</p>",
        "<hr/>",
    ]
    assert list(verbum_esbm.parse_lines(sample)) == [
        ("ровар", "м. Запазычана з польск. rower."),
    ]


def test_rows_accumulate_syncretic_tags_and_stressed_display():
    xml = """<Paradigm pdgId="3" lemma="заня+так" tag="NCIINF1" regulation="official">
      <Variant id="a" lemma="заня+так" pravapis="A2008">
        <Form tag="NS">заня+так</Form>
        <Form tag="AS">заня+так</Form>
        <Form tag="GS">заня+тку</Form>
        <Form tag="NP">заня+ткі</Form>
      </Variant>
    </Paradigm>"""
    data = Dataset()
    forms = list(data.add_paradigm(grammardb.parse_paradigm(etree.fromstring(xml))))
    by_form = {(f[0], f[2]): (f[3], f[4]) for f in forms}
    assert by_form[("занятак", "official")] == ("NS,AS", "заня\u0301так")
    assert by_form[("занятку", "official")] == ("GS", "заня\u0301тку")
    assert by_form[("заняткі", "official")] == ("NP", "заня\u0301ткі")


def test_tsblm_parser_multiple_senses_before_phraseology():
    sample = [
        '<p><strong class="hw">заня́так</strong>, -тку, <i><v-abbr>м.</v-abbr></i></p>',
        '<p class="ms-2"><strong>1.</strong> Тое, чым хто<v-abbr>-н.</v-abbr> заняты; справа.</p>',
        '<p class="ms-4"><v-ex><i>Род заняткаў.</i></v-ex></p>',
        '<p class="ms-2"><strong>2.</strong> <i><v-abbr>мн.</v-abbr></i> Вучэбныя гадзіны.</p>',
        '<p class="ms-4"><v-ex><i>У школе пачаліся заняткі.</i></v-ex></p>',
        "<p><v-abbr>◊</v-abbr></p>",
        '<p class="ms-2"><strong class="phr">Ісці на заняткі</strong> — вучыцца.</p>',
        "<hr/>",
    ]
    assert list(verbum_tsblm.parse_full_entries(sample)) == [
        (
            "занятак",
            ["Тое, чым хто-н. заняты; справа.", "мн. Вучэбныя гадзіны."],
            ["Род заняткаў.", "У школе пачаліся заняткі."],
        )
    ]


def test_tsbm_parser_and_fallback_priority():
    sample = [
        '<p class="ms-0"><strong class="hw" id="pysa">пы́са</strong>, <v-abbr>ж.</v-abbr></p>',
        '<p class="ms-2"><strong>1.</strong> Ніжняя частка галавы. '
        '<v-ex>Карова працягвае пысу.</v-ex> <i><span style="color: midnightblue">'
        '<v-abbr>Асіпенка</v-abbr></span></i><i>.</i></p>',
        '<p class="ms-2">•••</p>',
        '<p class="ms-2"><v-ex>Фразеалагізм</v-ex> — тлумачэнне.</p>',
        '<p class="ms-0"><strong class="hw">а</strong> <strong><sup>1</sup></strong></p>',
        '<p class="ms-2">Першая літара алфавіта.</p>',
        "<hr/>",
    ]
    assert list(verbum_tsbm.parse_full_entries(sample)) == [
        (
            "пыса",
            ["Ніжняя частка галавы."],
            ["Карова працягвае пысу. — Асіпенка."],
        ),
        ("а", ["Першая літара алфавіта."], []),
    ]

    xml = """<Paradigm pdgId="1" lemma="пы́са" tag="N" regulation="official">
      <Variant id="a" lemma="пы́са" pravapis="A2008"><Form tag="NS">пы́са</Form></Variant>
    </Paradigm>"""
    data = Dataset()
    list(data.add_paradigm(grammardb.parse_paradigm(etree.fromstring(xml))))
    row = data.be["пыса"][0]
    # TSBLM-2022 takes priority if already present; TSBM-1984 only fills missing definitions.
    data.add_definitions([("пыса", ["З ТСБЛМ."], [])], source="tsblm2022")
    data.add_definitions([("пыса", ["З ТСБМ."], ["Прыклад."])], source="tsbm1984")
    assert row.definition == "З ТСБЛМ." and row.definition_source == "tsblm2022"
    row.definition = None
    data.add_definitions([("пыса", ["З ТСБМ."], ["Прыклад."])], source="tsbm1984")
    assert row.definition == "З ТСБМ." and row.definition_source == "tsbm1984"
