import type { BrowseResponse } from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { BrowseView } from "@/components/listings/browse-view";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { fetchBrowseItems } from "@/lib/api-client";
import { getRequestClientContext } from "@/lib/auth";
import { parseBrowseSearchParams, type ActiveFilters } from "@/lib/browse-query";
import { getSafeMeta } from "@/lib/cached-data";
import { BrowseSkeleton } from "./loading";

export const metadata: Metadata = {
  title: "เลือกดูประกาศ",
};

async function BrowseResults({
  searchParams,
}: Pick<PageProps<"/browse">, "searchParams">) {
  const raw = await searchParams;
  const query = parseBrowseSearchParams(raw, { includeQuery: false });

  const [meta, client] = await Promise.all([getSafeMeta(), getRequestClientContext()]);
  await io();

  let response: BrowseResponse;
  let apiUnavailable = false;
  try {
    response = await fetchBrowseItems(query, client);
  } catch (error) {
    unstable_rethrow(error);
    apiUnavailable = true;
    response = {
      items: [],
      page: query.page,
      limit: query.limit,
      total: 0,
      source: "database",
    };
  }

  const filters: ActiveFilters = {
    category: query.category,
    dorm: query.dorm,
    tags: query.tags,
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    sort: query.sort,
    page: query.page,
  };

  const categoryName = query.category
    ? meta.categories.find((c) => c.slug === query.category)?.nameTh
    : undefined;
  const singleTagHeading =
    !categoryName && query.tags && query.tags.length === 1 ? `#${query.tags[0]}` : undefined;

  const nowIso = new Date().toISOString();

  return (
    <BrowseView
      meta={meta}
      response={response}
      filters={filters}
      heading={categoryName ?? singleTagHeading ?? "ผลการกรองประกาศ"}
      nowIso={nowIso}
      apiUnavailable={apiUnavailable}
      cachedCopy={false}
    />
  );
}

export default function BrowsePage(props: PageProps<"/browse">) {
  return (
    <MarketplaceShell>
      <Suspense fallback={<BrowseSkeleton />}>
        <BrowseResults searchParams={props.searchParams} />
      </Suspense>
    </MarketplaceShell>
  );
}
