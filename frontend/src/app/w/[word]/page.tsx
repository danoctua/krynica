import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import { Search } from "@/components/Search";
import { checkWord } from "@/lib/api";
import { fetchOpts } from "@/lib/cache";
import { describe } from "@/lib/describe";
import { DEFAULT_MODE, MODE_COOKIE, parseMode } from "@/lib/mode";
import { normalize, safeDecode, wordPath } from "@/lib/normalize";
import { t } from "@/lib/strings";
import type { CheckResponse, Mode } from "@/lib/types";

type Props = {
  params: Promise<{ word: string }>;
  searchParams: Promise<{ mode?: string | string[] }>;
};

// One backend call per request, shared by the page and its metadata.
const load = cache(
  async (key: string, mode: Mode = DEFAULT_MODE): Promise<CheckResponse | undefined> => {
    try {
      return await checkWord(key, mode, fetchOpts());
    } catch {
      // The page still renders; the browser retries the lookup.
      return undefined;
    }
  },
);

async function resolve(params: Props["params"]) {
  const word = safeDecode((await params).word);
  return { word, key: normalize(word) };
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { key } = await resolve(params);
  if (!key) return { title: t.notAWord };
  const metaMode: Mode = parseMode((await searchParams).mode) ?? DEFAULT_MODE;
  const data = await load(key, metaMode);
  const title = `${key} · ${t.siteName}`;
  const description = data ? describe(data, metaMode) : t.metaDescription;
  // Versioned so a new dataset or AI result gives a new image despite long caching.
  const version = new URLSearchParams({
    v: data?.dataset ?? "0",
    ai: data?.ai_cached?.likely_origin ?? "0",
    og: "5",
  });
  if (metaMode !== DEFAULT_MODE) version.set("mode", metaMode);
  const image = {
    url: `/og/${encodeURIComponent(key)}?${version}`,
    width: 1200,
    height: 630,
    alt: `${key}. ${description}`,
  };
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: wordPath(key, metaMode) },
    openGraph: {
      title,
      description,
      url: wordPath(key, metaMode),
      siteName: t.siteName,
      locale: "be_BY",
      type: "website",
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function WordPage({ params, searchParams }: Props) {
  const { word, key } = await resolve(params);
  if (!key) notFound();
  const urlMode = parseMode((await searchParams).mode);
  // Stress, apostrophe and case variants all lead to one address.
  if (word !== key) permanentRedirect(wordPath(key, urlMode ?? undefined));
  const cookieMode = parseMode((await cookies()).get(MODE_COOKIE)?.value) ?? DEFAULT_MODE;
  const effectiveMode = urlMode ?? cookieMode;
  const data = await load(key, effectiveMode);
  return (
    <Search
      initialKey={key}
      initialMode={cookieMode}
      initialOverrideMode={urlMode}
      initialData={data}
    />
  );
}
