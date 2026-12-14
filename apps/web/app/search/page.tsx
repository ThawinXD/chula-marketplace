import {
  BrowseQuerySchema,
  LIMITS,
  suggestionWord,
  type BrowseQuery,
  type BrowseResponse,
  type ItemCard as ItemCardData,
} from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import type { ActiveFilters } from "@/components/listings/browse-controls";
import { BrowseView } from "@/components/listings/browse-view";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { fetchBrowseItems, isApiError } from "@/lib/api-client";
import { getRequestClientContext } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import SearchLoading from "./loading";

export const metadata: Metadata = {
  title: "ค้นหาประกาศ",
};

function firstParam(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

async function SearchResults({
  searchParams,
}: Pick<PageProps<"/search">, "searchParams">) {
  const raw = await searchParams;
  const parsed = BrowseQuerySchema.safeParse({
    q: firstParam(raw.q),
    category: firstParam(raw.category),
    dorm: firstParam(raw.dorm),
    minPrice: firstParam(raw.minPrice),
    maxPrice: firstParam(raw.maxPrice),
    sort: firstParam(raw.sort),
    page: firstParam(raw.page),
  });

  const query: BrowseQuery = parsed.success
    ? parsed.data
    : { q: undefined, page: 1, limit: LIMITS.browseDefaultLimit, purpose: "SEARCH" };

  const [meta, client] = await Promise.all([getSafeMeta(), getRequestClientContext()]);
  await io();

  let response: BrowseResponse = {
    items: [],
    page: query.page,
    limit: query.limit,
    total: 0,
    source: "search",
  };
  let searchUnavailable = false;
  let apiUnavailable = false;

  try {
    response = await fetchBrowseItems(query, client);
  } catch (error) {
    unstable_rethrow(error);
    if (isApiError(error) && error.code === "SEARCH_UNAVAILABLE") {
      searchUnavailable = true;
      // Fall back to Postgres filtered browsing without the search query
      try {
        response = await fetchBrowseItems(
          {
            category: query.category,
            dorm: query.dorm,
            minPrice: query.minPrice,
            maxPrice: query.maxPrice,
            sort: query.sort === "relevance" ? "newest" : query.sort ?? "newest",
            page: query.page,
            limit: query.limit,
          },
          client,
        );
      } catch (fallbackError) {
        unstable_rethrow(fallbackError);
        apiUnavailable = true;
      }
    } else {
      apiUnavailable = true;
    }
  }

  let suggestedWord: string | null = null;
  let otherDormItems: ItemCardData[] = [];

  if (!searchUnavailable && !apiUnavailable && query.q && response.items.length === 0) {
    const candidate = suggestionWord(query.q);
    if (candidate && candidate.toLowerCase() !== query.q.trim().toLowerCase()) {
      suggestedWord = candidate;
    }
    const suggestionTerm = candidate;
    if (query.dorm && suggestionTerm) {
      try {
        const suggestionRes = await fetchBrowseItems(
          {
            q: suggestionTerm,
            category: query.category,
            minPrice: query.minPrice,
            maxPrice: query.maxPrice,
            limit: LIMITS.suggestionMaxLimit,
            purpose: "SUGGESTION",
          },
          client,
        );
        const filteredDormId = meta.dormBuildings.find((d) => d.slug === query.dorm)?.id;
        otherDormItems = suggestionRes.items.filter(
          (item) => filteredDormId === undefined || item.dormBuildingId !== filteredDormId,
        );
        if (!suggestedWord && otherDormItems.length > 0) {
          suggestedWord = suggestionTerm;
        }
      } catch (suggestionError) {
        unstable_rethrow(suggestionError);
        otherDormItems = [];
      }
    }
  }

  const filters: ActiveFilters = {
    q: query.q,
    category: query.category,
    dorm: query.dorm,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    sort: query.sort,
    page: query.page,
  };

  const nowIso = new Date().toISOString();

  return (
    <MarketplaceShell initialQuery={query.q ?? ""}>
      <BrowseView
        meta={meta}
        response={response}
        filters={filters}
        heading={query.q ? `ผลการค้นหา “${query.q}”` : "ค้นหาประกาศ"}
        nowIso={nowIso}
        suggestionWordText={suggestedWord}
        otherDormItems={otherDormItems}
        searchUnavailable={searchUnavailable}
        apiUnavailable={apiUnavailable}
      />
    </MarketplaceShell>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <Suspense
      fallback={
        <MarketplaceShell>
          <SearchLoading />
        </MarketplaceShell>
      }
    >
      <SearchResults searchParams={props.searchParams} />
    </Suspense>
  );
}
