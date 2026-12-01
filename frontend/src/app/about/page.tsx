import type { Metadata } from "next";

import { SupportSection } from "@/components/SupportSection";
import { t } from "@/lib/strings";

export const metadata: Metadata = { title: t.about };

const RULES = [
  "Афіцыйны правапіс: слова або форма пазначаныя ў Граматычнай базе паводле правілаў 2008 года. Словы, пазначаныя толькі паводле правілаў 1957 года, паказваюцца як «толькі да 2008». Ненарматыўныя формы знаходзяцца, але не атрымліваюць пазнакі «ёсць».",
  "Клясычны правапіс: слова ёсць у слоўніку праверкі клясычнага правапісу (2005). У ім ёсць не ўсе формы, таму адсутнасць формы не значыць, што яе няма ў мове.",
  "Адпаведнікі паміж правапісамі атрыманыя праграмай taraskevizer і правераныя па клясычным слоўніку.",
  "Адпаведнікі рускіх слоў узятыя з руска-беларускага слоўніка. Клясычныя адпаведнікі з пазнакай «паводле правілаў» выведзеныя з афіцыйных.",
  "Разбор ШІ (Gemini) запускаецца толькі па вашым запыце. Ён можа памыляцца, а прапанаваныя ім словы правяраюцца па слоўніках. Колькасць разбораў на тыдзень для аднаго адраса абмежаваная і паказваецца каля кнопкі; новыя з'яўляюцца ў панядзелак (па UTC). Гатовыя разборы ў ліміт не лічацца.",
  "Слова дня выбіраецца выпадкова з агульнаўжывальных слоў акадэмічных слоўнікаў, якія не падобныя на свой рускі адпаведнік.",
];

const STORED = [
  "Для спісу папулярных слоў: знойдзенае слова, дата і хэш IP-адраса, які мяняецца кожны тыдзень. Запісы выдаляюцца праз 30 дзён.",
  "Для ліміту разбораў ШІ: хэш IP-адраса і колькасць разбораў за тыдзень. Запісы выдаляюцца праз 8 тыдняў.",
  "Самі IP-адрасы не захоўваюцца.",
];

const SOURCES = [
  {
    name: "Граматычная база (bnkorpus.info)",
    use: "Афіцыйны правапіс, формы слоў, спасылкі на акадэмічныя слоўнікі",
    license: "CC BY-SA 4.0",
    url: "https://github.com/Belarus/GrammarDB",
  },
  {
    name: "spell-be-tarask",
    use: "Клясычны правапіс і яго формы",
    license: "CC BY-SA 3.0",
    url: "https://github.com/375gnu/spell-be-tarask",
  },
  {
    name: "verbum.by",
    use: "Руска-беларускі і беларуска-рускі слоўнікі: наяўнасць слова і кароткія пазнакі",
    license: "Ліцэнзія не пазначаная",
    url: "https://verbum.by",
  },
  {
    name: "taraskevizer",
    use: "Пераўтварэнне афіцыйнага правапісу ў клясычны",
    license: "MIT",
    url: "https://github.com/GooseOb/taraskevizer",
  },
  {
    name: "pymorphy3 і OpenCorpora",
    use: "Пачатковыя формы рускіх слоў",
    license: "MIT, слоўнікі CC BY-SA",
    url: "https://github.com/no-plagiarism/pymorphy3",
  },
];

export default function About() {
  return (
    <article className="flex max-w-[65ch] flex-col gap-8 pt-8 md:pt-10">
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-[40px] leading-[1.05] font-medium tracking-[-0.03em]">
          {t.about}
        </h1>
        <p className="text-base leading-[1.55]">
          Крыніца паказвае, ці ёсць слова ў афіцыйным і клясычным правапісах і з якіх слоўнікаў
          гэта вядома. Яна не ацэньвае мову, а збірае факты са слоўнікаў.
        </p>
      </div>
      <SupportSection />
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-medium">Як вызначаецца статус</h2>
        <ul className="flex flex-col">
          {RULES.map((rule) => (
            <li key={rule} className="border-t border-line py-3 text-base leading-[1.55]">
              {rule}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-medium">Што захоўваецца</h2>
        <ul className="flex flex-col">
          {STORED.map((line) => (
            <li key={line} className="border-t border-line py-3 text-base leading-[1.55]">
              {line}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-medium">{t.sources}</h2>
        <ul className="flex flex-col">
          {SOURCES.map((source) => (
            <li key={source.name} className="flex flex-col gap-1 border-t border-line py-3">
              <a
                href={source.url}
                className="flex min-h-11 items-center text-base font-medium text-rust hover:text-rust-hover"
              >
                {source.name}
              </a>
              <span className="text-sm leading-[1.45]">{source.use}.</span>
              <span className="text-sm text-muted">{source.license}</span>
            </li>
          ))}
        </ul>
        <p className="text-sm leading-[1.55] text-muted">
          Зводныя дадзеныя заснаваныя на матэрыялах CC BY-SA, таму любая іх публікацыя таксама
          мусіць быць на ўмовах CC BY-SA.
        </p>
      </section>
    </article>
  );
}
