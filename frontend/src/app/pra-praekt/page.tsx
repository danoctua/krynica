import type { Metadata } from "next";

import { SupportSection } from "@/components/SupportSection";
import { t } from "@/lib/strings";

export const metadata: Metadata = { title: t.about };

const RULES = [
  "Афіцыйны правапіс: слова або форма пазначаныя ў Граматычнай базе паводле правілаў 2008 года. Словы, пазначаныя толькі паводле правілаў 1957 года, паказваюцца як «толькі да 2008». Ненарматыўныя формы знаходзяцца, але не атрымліваюць пазнакі «ёсць».",
  "Клясычны правапіс: слова ёсць у слоўніку праверкі клясычнага правапісу (2005). У ім ёсць не ўсе формы, таму адсутнасць формы не значыць, што яе няма ў мове.",
  "Адпаведнікі паміж правапісамі атрыманыя праграмай taraskevizer і правераныя па клясычным слоўніку.",
  "Разбор ШІ (Gemini) і праверка сказаў запускаюцца толькі па вашым запыце. ШІ можа памыляцца, а прапанаваныя ім словы правяраюцца па слоўніках. Для прыкладаў ужывання і глыбокага аналізу тэкстаў могуць выкарыстоўвацца жывыя сказы з Беларускага нацыянальнага корпусу (bnkorpus.info). Колькасць зваротаў да ШІ на тыдзень абмежаваная і аднаўляецца ў панядзелак (па UTC).",
  "Слова дня выбіраецца выпадкова з агульнаўжывальных слоў акадэмічных слоўнікаў.",
];

const STORED = [
  "Для спісу папулярных слоў: знойдзенае слова, дата і хэш IP-адраса, які мяняецца кожны тыдзень. Запісы выдаляюцца праз 30 дзён.",
  "Для ліміту запытаў да ШІ: хэш IP-адраса і колькасць запытаў за тыдзень. Запісы выдаляюцца праз 8 тыдняў.",
  "Тэксты, якія вы правяраеце ў раздзеле «Сказы», на серверы не захоўваюцца і не запісваюцца ў журналы.",
  "Самі IP-адрасы не захоўваюцца.",
];

const SOURCES = [
  {
    name: "Беларускі нацыянальны корпус (bnkorpus.info)",
    use: "Жывыя прыклады ўжывання слоў і спалучальнасць у сучасных тэкстах (рухавік Software-Korpus)",
    license: "Рухавік GPLv3 (github.com/alex73/Software-Korpus), тэксты належаць праваўладальнікам",
    url: "https://bnkorpus.info/korpus.html",
  },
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
    use: "Тлумачальны, этымалагічны, руска-беларускі і беларуска-рускі слоўнікі",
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

export default function PraPraekt() {
  return (
    <article className="flex max-w-[65ch] flex-col gap-8 pt-2 md:pt-8">
      <div className="flex flex-col gap-3">
        <h1 className="font-display text-[38px] leading-[1.05] font-medium tracking-[-0.03em] md:text-[52px]">
          {t.about}
        </h1>
        <p className="text-base leading-[1.55]">
          Крыніца правярае і асобныя беларускія словы (афіцыйны і клясычны правапісы, тлумачэнні,
          крыніцы), і цэлыя тэксты — спачатку па слоўніках, а пры патрэбе з дадатковым
          выпраўленнем памылак праз ШІ. Яна не ацэньвае мову, а абапіраецца на факты са слоўнікаў.
        </p>
      </div>
      <SupportSection />
      <section className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-medium">{t.telegram}</h2>
        <p className="text-base leading-[1.55]">
          Крыніца таксама працуе ў Telegram — як міні-дадатак і для хуткай праверкі слоў у любым
          чаце праз{" "}
          <a
            href="https://t.me/krynica_ai"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-rust hover:text-rust-hover"
          >
            @krynica_ai
          </a>
          .
        </p>
      </section>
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
