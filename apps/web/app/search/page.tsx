import {
  LIMITS,
  suggestionWord,
  type BrowseResponse,
  type ItemCard as ItemCardData,
  type BrowseQuery,
  type MetaResponse,
} from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { BrowseView } from "@/components/listings/browse-view";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { fetchBrowseItems, isApiError } from "@/lib/api-client";
import { getRequestClientContext } from "@/lib/auth";
import {
  parseBrowseSearchParams,
  type ActiveFilters,
} from "@/lib/browse-query";
import { getSafeMeta } from "@/lib/cached-data";
import { BrowseSkeleton } from "../browse/loading";

export const metadata: Metadata = {
  title: "ค้นหาประกาศ",
};

function filtersOf(query: BrowseQuery): ActiveFilters {
  return {
    q: query.q,
    category: query.category,
    dorm: query.dorm,
    tags: query.tags,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    sort: query.sort,
    page: query.page,
  };
}

function headingOf(query: BrowseQuery): string {
  return query.q ? `ผลการค้นหา “${query.q}”` : "ค้นหาประกาศ";
}

async function SearchResults({ query, meta }: { query: BrowseQuery; meta: MetaResponse }) {
  const client = await getRequestClientContext();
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
            tags: query.tags,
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
  let otherDormWord: string | null = null;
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
            tags: query.tags,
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
        if (otherDormItems.length > 0) {
          otherDormWord = suggestionTerm;
        }
      } catch (suggestionError) {
        unstable_rethrow(suggestionError);
        otherDormItems = [];
      }
    }
  }

  const filters = filtersOf(query);
  const nowIso = new Date().toISOString();

  return (
    <MarketplaceShell initialQuery={query.q ?? ""} hideMobileHeader={Boolean(query.q)}>
      <BrowseView
        meta={meta}
        response={response}
        filters={filters}
        heading={headingOf(query)}
        nowIso={nowIso}
        suggestionWordText={suggestedWord}
        otherDormWordText={otherDormWord}
        otherDormItems={otherDormItems}
        searchUnavailable={searchUnavailable}
        apiUnavailable={apiUnavailable}
      />
    </MarketplaceShell>
  );
}

/**
 * Reads the query (and the cached category and dorm lists), then streams the results. While they
 * load, the page's own controls already show for real, with the term in the search bar and the
 * heading; only the count and the cards are skeletons. (The route's loading.tsx can't read the
 * query, so it stays a generic skeleton for the moment before this renders.)
 */
async function SearchFrame({ searchParams }: Pick<PageProps<"/search">, "searchParams">) {
  const raw = await searchParams;
  const query = parseBrowseSearchParams(raw, { includeQuery: true });
  const meta = await getSafeMeta();
  const emptyResponse: BrowseResponse = {
    items: [],
    page: query.page,
    limit: query.limit,
    total: 0,
    source: "search",
  };

  return (
    <Suspense
      fallback={
        <MarketplaceShell initialQuery={query.q ?? ""} hideMobileHeader={Boolean(query.q)}>
          <BrowseView
            meta={meta}
            response={emptyResponse}
            filters={filtersOf(query)}
            heading={headingOf(query)}
            loading
          />
        </MarketplaceShell>
      }
    >
      <SearchResults query={query} meta={meta} />
    </Suspense>
  );
}

export default function SearchPage(props: PageProps<"/search">) {
  return (
    <Suspense
      fallback={
        <MarketplaceShell>
          <BrowseSkeleton />
        </MarketplaceShell>
      }
    >
      <SearchFrame searchParams={props.searchParams} />
    </Suspense>
  );
}
