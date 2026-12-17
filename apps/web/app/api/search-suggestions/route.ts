import { connection, NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import type { Lookup } from "@chula-marketplace/shared";
import { getCachedMeta, getSafeSearchSuggestions } from "@/lib/cached-data";
import { buildWebSuggestions, type SearchSuggestionsPayload } from "@/lib/search-suggestions";

const FRESH_CACHE_CONTROL = "public, s-maxage=3600, stale-while-revalidate=86400";
// While the API is down, serve what we have but ask again soon.
const DEGRADED_CACHE_CONTROL = "public, s-maxage=60, stale-while-revalidate=60";

async function getMetaLookups(): Promise<{
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  unavailable: boolean;
}> {
  try {
    const meta = await getCachedMeta();
    return { categories: meta.categories, dormBuildings: meta.dormBuildings, unavailable: false };
  } catch (error) {
    unstable_rethrow(error);
    return { categories: [], dormBuildings: [], unavailable: true };
  }
}

/**
 * The search-box suggestion list: word and tag suggestions from live listings, plus categories and
 * dorm buildings. The browser fetches it once per page session. Public data only.
 */
export async function GET(): Promise<NextResponse<SearchSuggestionsPayload>> {
  // Run per request (from the cached getters), so a fallback built during an outage is never
  // frozen into a prerendered response; the CDN caches it according to Cache-Control below.
  await connection();
  const [words, lookups] = await Promise.all([getSafeSearchSuggestions(), getMetaLookups()]);
  const suggestions = buildWebSuggestions(words.suggestions, lookups);
  const degraded = words.unavailable || lookups.unavailable;
  return NextResponse.json(
    { suggestions },
    {
      status: 200,
      headers: { "Cache-Control": degraded ? DEGRADED_CACHE_CONTROL : FRESH_CACHE_CONTROL },
    },
  );
}
