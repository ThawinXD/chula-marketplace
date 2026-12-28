import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import {
  LIMITS,
  RUNTIME_LIMIT_DEFAULTS,
  UuidSchema,
  type BrowseResponse,
  type ItemCard,
  type ItemDetail,
  type MetaResponse,
  type SearchSuggestion,
} from "@chula-marketplace/shared";
import {
  fetchBrowseItems,
  fetchMeta,
  fetchPublicItem,
  fetchSearchSuggestions,
  isApiError,
} from "./api-client";

const EMPTY_META: MetaResponse = {
  categories: [],
  dormBuildings: [],
  predefinedTags: [],
  limits: { ...LIMITS, ...RUNTIME_LIMIT_DEFAULTS },
  policyVersions: { tos: "2026-12-28", privacy: "2026-12-28" },
};

const EMPTY_BROWSE: BrowseResponse = {
  items: [],
  page: 1,
  limit: LIMITS.browseDefaultLimit,
  total: 0,
  source: "database",
};

/**
 * Cached lookups (categories, dorm buildings, predefined tags, limits, policy versions).
 * Uses no cookies or client headers so the entry is shared across all visitors.
 */
export async function getCachedMeta(): Promise<MetaResponse> {
  "use cache";
  cacheLife({
    stale: 300,
    revalidate: 300,
    expire: 60 * 60 * 24 * 7,
  });
  cacheTag("meta");
  return fetchMeta();
}

/**
 * Cached newest listings for `/` and `/c/[slug]`.
 * Captures `renderedAt` inside the cached scope so relative timestamps stay deterministic during prerender.
 */
export async function getCachedBrowsePage(
  categorySlug?: string,
  page = 1,
): Promise<{ data: BrowseResponse; renderedAt: string }> {
  "use cache";
  cacheLife({
    stale: 60,
    revalidate: 60,
    expire: 60 * 60 * 24 * 7,
  });
  cacheTag("browse");
  const data = await fetchBrowseItems({
    category: categorySlug,
    sort: "newest",
    page,
    limit: LIMITS.browseDefaultLimit,
  });
  return { data, renderedAt: new Date().toISOString() };
}

async function loadCachedPublicItemView(
  id: string,
): Promise<{ item: ItemDetail; renderedAt: string } | null> {
  "use cache";
  cacheTag(`item:${id}`);

  let item: ItemDetail;
  try {
    item = await fetchPublicItem(id);
  } catch (error) {
    unstable_rethrow(error);
    if (isApiError(error) && (error.status === 404 || error.status === 400)) {
      cacheLife({
        stale: 300,
        revalidate: 300,
        expire: 60 * 60 * 24 * 7,
      });
      return null;
    }
    throw error;
  }

  const expiresMs = Date.parse(item.expiresAt);
  if (Number.isFinite(expiresMs)) {
    const remainingSec = Math.floor((expiresMs - Date.now()) / 1000);
    if (remainingSec <= 0) {
      cacheLife({ stale: 30, revalidate: 30, expire: 31 });
      return null;
    }
    const stale = Math.min(300, remainingSec);
    const revalidate = Math.min(300, Math.max(1, remainingSec - 1));
    const expire = Math.max(revalidate + 1, Math.min(60 * 60 * 24 * 7, remainingSec));
    cacheLife({ stale, revalidate, expire });
  } else {
    cacheLife({
      stale: 300,
      revalidate: 300,
      expire: 60 * 60 * 24 * 7,
    });
  }

  return { item, renderedAt: new Date().toISOString() };
}

/**
 * Cached public listing detail + render timestamp for `/items/[id]` and `/og/items/[id]`.
 * Rejects malformed non-UUIDs before touching `"use cache"` and bounds cache lifetime to `expiresAt`.
 * Returns null on 404 or already-expired listings; rethrows outages so stale entries keep serving.
 */
export async function getCachedPublicItemView(
  id: string,
): Promise<{ item: ItemDetail; renderedAt: string } | null> {
  if (!UuidSchema.safeParse(id).success) {
    return null;
  }
  return loadCachedPublicItemView(id);
}

export async function getCachedPublicItem(id: string): Promise<ItemDetail | null> {
  const view = await getCachedPublicItemView(id);
  return view?.item ?? null;
}

/**
 * Cached related listings from the same dorm for the listing detail page.
 */
export async function getCachedMoreFromDorm(
  dormSlug: string,
  excludeItemId: string,
): Promise<ItemCard[]> {
  "use cache";
  cacheLife({
    stale: 60,
    revalidate: 60,
    expire: 60 * 60 * 24 * 7,
  });
  cacheTag("browse");
  const res = await fetchBrowseItems({
    dorm: dormSlug,
    sort: "newest",
    page: 1,
    limit: 5,
  });
  return res.items.filter((item) => item.id !== excludeItemId).slice(0, 4);
}

/**
 * Cached search-box word and tag suggestions. The list changes slowly (it counts sellers across
 * live listings), so it is kept for hours and shared by every visitor. Throws on API failure so a
 * failed fetch is never cached; a stale entry keeps serving while the home server is down.
 */
export async function getCachedSearchSuggestions(): Promise<SearchSuggestion[]> {
  "use cache";
  cacheLife({
    stale: 60 * 60,
    revalidate: 3 * 60 * 60,
    expire: 60 * 60 * 24 * 7,
  });
  cacheTag("search-suggestions");
  const res = await fetchSearchSuggestions();
  return res.suggestions;
}

/** Outage-safe wrapper: an empty list (flagged unavailable) if the API is cold/unreachable. */
export async function getSafeSearchSuggestions(): Promise<{
  suggestions: SearchSuggestion[];
  unavailable: boolean;
}> {
  try {
    return { suggestions: await getCachedSearchSuggestions(), unavailable: false };
  } catch (error) {
    unstable_rethrow(error);
    return { suggestions: [], unavailable: true };
  }
}

/** Outage-safe wrapper returning empty metadata if the API is cold/unreachable. */
export async function getSafeMeta(): Promise<MetaResponse> {
  try {
    return await getCachedMeta();
  } catch (error) {
    unstable_rethrow(error);
    return EMPTY_META;
  }
}

/** Outage-safe wrapper returning cached latest listings or an empty fallback if cold. */
export async function getSafeLatestBrowse(
  categorySlug?: string,
  page = 1,
): Promise<{ data: BrowseResponse; renderedAt: string | null; unavailable: boolean }> {
  try {
    const { data, renderedAt } = await getCachedBrowsePage(categorySlug, page);
    return { data, renderedAt, unavailable: false };
  } catch (error) {
    unstable_rethrow(error);
    return { data: EMPTY_BROWSE, renderedAt: null, unavailable: true };
  }
}
