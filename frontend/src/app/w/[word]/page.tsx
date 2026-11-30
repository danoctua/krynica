import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { cache } from "react";

import { Search } from "@/components/Search";
import { checkWord } from "@/lib/api";
import { fetchOpts } from "@/lib/cache";
import { describe } from "@/lib/describe";
import { normalize, safeDecode, wordPath } from "@/lib/normalize";
import { t } from "@/lib/strings";
import type { CheckResponse } from "@/lib/types";

type Props = { params: Promise<{ word: string }> };

// One backend call per request, shared by the page and its metadata.
const load = cache(async (key: string): Promise<CheckResponse | undefined> => {
  try {
    return await checkWord(key, "all", fetchOpts());
  } catch {
    // The page still renders; the browser retries the lookup.
    return undefined;
  }
});

async function resolve(params: Props["params"]) {
  const word = safeDecode((await params).word);
  return { word, key: normalize(word) };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { key } = await resolve(params);
  if (!key) return { title: t.notAWord };
  const data = await load(key);
  const title = `${key} · ${t.siteName}`;
  const description = data ? describe(data) : t.metaDescription;
  // Versioned so a new dataset or AI result gives a new image despite long caching.
  const version = new URLSearchParams({
    v: data?.dataset ?? "0",
    ai: data?.ai_cached?.likely_origin ?? "0",
  });
  const image = {
    url: `/og/${encodeURIComponent(key)}?${version}`,
    width: 1200,
    height: 630,
    alt: `${key}. ${description}`,
  };
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: wordPath(key) },
    openGraph: {
      title,
      description,
      url: wordPath(key),
      siteName: t.siteName,
      locale: "be_BY",
      type: "website",
      images: [image],
    },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function WordPage({ params }: Props) {
  const { word, key } = await resolve(params);
  if (!key) notFound();
  // Stress, apostrophe and case variants all lead to one address.
  if (word !== key) permanentRedirect(wordPath(key));
  const data = await load(key);
  return <Search initialKey={key} initialData={data} />;
}
