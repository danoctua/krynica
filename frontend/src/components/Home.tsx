"use client";

import { useQuery } from "@tanstack/react-query";

import { getPopular, getWordOfDay } from "@/lib/api";
import { t } from "@/lib/strings";
import type { Popular, PopularWord, WordOfDay } from "@/lib/types";

import { WordLink } from "./WordLink";

/** Fewer popular words than this and the examples are shown instead. */
const POPULAR_MIN = 3;

export interface HomeData {
  wordOfDay: WordOfDay | null;
  popular: Popular | null;
}

function WordOfDayBlock({ data }: { data: WordOfDay }) {
  const { result } = data;
  // The official spelling leads; the classical one is added only when it is spelled differently.
  const classical = result.bridge?.to_standard === "classical" ? result.bridge.lemma : null;
  const pos = result.pos ? t.pos[result.pos]?.toLowerCase() : null;
  const definition = result.definition?.text;
  return (
    <section className="flex flex-col" data-testid="word-of-day">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted">{t.wordOfDay}</h2>
      </div>
      <WordLink
        word={result.key}
        counted={false}
        className="group flex flex-col gap-2.5 rounded-card border border-line border-t-2 border-t-rust bg-raised p-5 transition-colors hover:border-line-strong md:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <span
            lang="be"
            className="font-serif text-[30px] leading-[1.15] font-medium group-hover:text-rust md:text-[34px]"
          >
            {result.lemma}
            {classical && (
              <>
                {" "}
                <span data-testid="word-of-day-classical" className="text-lg font-normal text-muted">
                  ({t.classicalShort} {classical})
                </span>
              </>
            )}
            {pos && (
              <>
                {" "}
                <span className="font-sans text-base font-normal text-muted">({pos})</span>
              </>
            )}
          </span>
          <span className="mt-1 shrink-0 text-sm text-rust/80 group-hover:text-rust" aria-hidden="true">
            →
          </span>
        </div>
        {definition && (
          <p className="line-clamp-3 text-sm leading-relaxed text-muted md:text-base">
            {definition}
          </p>
        )}
      </WordLink>
    </section>
  );
}

function popularLabel(word: PopularWord): string {
  if (word.lang === "ru") return t.inRussianShort;
  if (word.official && word.classical) return t.bothStandards;
  return word.official ? t.tag.official : word.classical ? t.tag.classical : "";
}

function WordList({
  title,
  testId,
  items,
}: {
  title: string;
  testId: string;
  items: { word: string; text: string; label: string; lang: string }[];
}) {
  return (
    <section className="flex flex-col" data-testid={testId}>
      <h2 className="mb-2 text-sm font-medium text-muted">{title}</h2>
      <ul className="border-b border-line">
        {items.map((item) => (
          <li key={item.word} className="border-t border-line">
            <WordLink
              word={item.word}
              counted={false}
              className="group flex min-h-[52px] items-center justify-between gap-3"
            >
              <span lang={item.lang} className="font-serif text-lg font-medium group-hover:text-rust">
                {item.text}
              </span>
              <span className="flex items-center gap-2 text-sm text-muted">
                <span>{item.label}</span>
                <span className="text-rust/80 group-hover:text-rust" aria-hidden="true">
                  →
                </span>
              </span>
            </WordLink>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Word of the day and popular searches, below the search box on the home page. Their links are
 * not counted as searches, or the popular list would feed on itself.
 */
export function HomeSections({ initial }: { initial?: HomeData }) {
  // Server-rendered data first; fetched in the browser after client-side navigation home.
  const wordOfDay = useQuery({
    queryKey: ["word-of-day"],
    queryFn: ({ signal }) => getWordOfDay({ signal }),
    initialData: initial?.wordOfDay ?? undefined,
    staleTime: 10 * 60_000,
    retry: false,
  });
  const popular = useQuery({
    queryKey: ["popular"],
    queryFn: ({ signal }) => getPopular({ signal }),
    initialData: initial?.popular ?? undefined,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const words = popular.data?.words ?? [];
  return (
    <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:items-start">
      {wordOfDay.data && <WordOfDayBlock data={wordOfDay.data} />}
      {words.length >= POPULAR_MIN ? (
        <WordList
          title={t.popularTitle}
          testId="popular"
          items={words.map((word) => ({
            word: word.key,
            text: word.lemma,
            label: popularLabel(word),
            lang: word.lang,
          }))}
        />
      ) : (
        <WordList
          title={t.tryTitle}
          testId="examples"
          items={t.examples.map((example) => ({
            word: example.word,
            text: example.word,
            label: example.label,
            lang: example.lang,
          }))}
        />
      )}
    </div>
  );
}
