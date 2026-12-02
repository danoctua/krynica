import { cookies } from "next/headers";

import { HomeSections, type HomeData } from "@/components/Home";
import { Search } from "@/components/Search";
import { getPopular, getWordOfDay } from "@/lib/api";
import { cacheEnabled } from "@/lib/cache";
import { DEFAULT_MODE, MODE_COOKIE, parseMode } from "@/lib/mode";

// The word changes at midnight UTC and the list moves slowly: five minutes is fresh enough.
function fetchOpts(): RequestInit {
  return cacheEnabled() ? { next: { revalidate: 300 } } : { cache: "no-store" };
}

async function load(): Promise<HomeData> {
  // Either block is left out when the API cannot give it.
  const [wordOfDay, popular] = await Promise.all([
    getWordOfDay(fetchOpts()).catch(() => null),
    getPopular(fetchOpts()).catch(() => null),
  ]);
  return { wordOfDay, popular };
}

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ mode?: string | string[] }>;
}) {
  const urlMode = parseMode((await searchParams).mode);
  const cookieMode = parseMode((await cookies()).get(MODE_COOKIE)?.value) ?? DEFAULT_MODE;
  return (
    <Search
      initialMode={cookieMode}
      initialOverrideMode={urlMode}
      home={<HomeSections initial={await load()} />}
    />
  );
}
