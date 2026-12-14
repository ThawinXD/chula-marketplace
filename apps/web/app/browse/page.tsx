import {
  BrowseQuerySchema,
  LIMITS,
  type BrowseQuery,
  type BrowseResponse,
} from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import type { ActiveFilters } from "@/components/listings/browse-controls";
import { BrowseView } from "@/components/listings/browse-view";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { fetchBrowseItems } from "@/lib/api-client";
import { getRequestClientContext } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import BrowseLoading from "./loading";

export const metadata: Metadata = {
  title: "เลือกดูประกาศ",
};

function firstParam(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

async function BrowseResults({
  searchParams,
}: Pick<PageProps<"/browse">, "searchParams">) {
  const raw = await searchParams;
  const parsed = BrowseQuerySchema.safeParse({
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
    minPrice: query.minPrice,
    maxPrice: query.maxPrice,
    sort: query.sort,
    page: query.page,
  };

  const categoryName = query.category
    ? meta.categories.find((c) => c.slug === query.category)?.nameTh
    : undefined;

  const nowIso = new Date().toISOString();

  return (
    <BrowseView
      meta={meta}
      response={response}
      filters={filters}
      heading={categoryName ?? "ผลการกรองประกาศ"}
      nowIso={nowIso}
      apiUnavailable={apiUnavailable}
    />
  );
}

export default function BrowsePage(props: PageProps<"/browse">) {
  return (
    <MarketplaceShell>
      <Suspense fallback={<BrowseLoading />}>
        <BrowseResults searchParams={props.searchParams} />
      </Suspense>
    </MarketplaceShell>
  );
}
