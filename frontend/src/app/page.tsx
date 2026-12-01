import { HomeSections, type HomeData } from "@/components/Home";
import { Search } from "@/components/Search";
import { getPopular, getWordOfDay } from "@/lib/api";
import { cacheEnabled } from "@/lib/cache";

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

export default async function Home() {
  return <Search home={<HomeSections initial={await load()} />} />;
}
