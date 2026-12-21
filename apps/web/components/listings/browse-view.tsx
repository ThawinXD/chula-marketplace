import type { BrowseResponse, ItemCard as ItemCardData, MetaResponse } from "@chula-marketplace/shared";
import { Search } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { RefreshOnReturn } from "@/components/listings/refresh-on-return";
import { buttonClasses } from "@/components/ui/button";
import { ItemCardSkeleton, Skeleton } from "@/components/ui/skeleton";
import {
  buildFilterHref,
  formatPriceRangeLabel,
  type ActiveFilters,
} from "@/lib/browse-query";
import {
  SEARCH_UNAVAILABLE_BODY,
  SEARCH_UNAVAILABLE_FALLBACK_HEADING,
  searchUnavailableTitle,
} from "@/lib/copy/errors";
import {
  ActiveFilterChips,
  BrowseToolbarControls,
  DesktopFilterSidebar,
  MobileSearchAndCategories,
  OfflineUpdatedLabel,
} from "./browse-controls";
import { ItemCard } from "./item-card";

export interface BrowseViewProps {
  meta: MetaResponse;
  response: BrowseResponse;
  filters: ActiveFilters;
  heading: string;
  nowIso?: string | null;
  suggestionWordText?: string | null;
  otherDormWordText?: string | null;
  otherDormItems?: ItemCardData[];
  searchUnavailable?: boolean;
  apiUnavailable?: boolean;
  /** True on cached SWR routes (`/`, `/c/[slug]`); false on dynamic SSR routes (`/browse`, `/search`). */
  cachedCopy?: boolean;
  /**
   * Results still loading: the page's own controls render for real (search bar, chips, sidebar,
   * heading, sort) and only the count and the cards are skeletons.
   */
  loading?: boolean;
}

export function BrowseView({
  meta,
  response,
  filters,
  heading,
  nowIso,
  suggestionWordText,
  otherDormWordText,
  otherDormItems = [],
  searchUnavailable = false,
  apiUnavailable = false,
  cachedCopy = true,
  loading = false,
}: BrowseViewProps) {
  const dormById = new Map(meta.dormBuildings.map((d) => [d.id, d]));
  const totalPages = Math.max(1, Math.ceil(response.total / response.limit));
  const currentPage = response.page;

  const hasFilters =
    Boolean(filters.category) ||
    Boolean(filters.dorm) ||
    Boolean(filters.tags && filters.tags.length > 0) ||
    filters.minPrice !== undefined ||
    filters.maxPrice !== undefined;

  const hasNonCategoryFilter =
    Boolean(filters.dorm) ||
    Boolean(filters.q) ||
    Boolean(filters.tags && filters.tags.length > 0) ||
    filters.minPrice !== undefined ||
    filters.maxPrice !== undefined;

  let sidebarCategoryCounts: Record<string, number> | undefined;
  let sidebarTotalCount: number | undefined;
  if (loading || searchUnavailable) {
    if (!hasNonCategoryFilter && !searchUnavailable) {
      sidebarCategoryCounts = meta.liveCategoryCounts;
      sidebarTotalCount = meta.liveTotalCount;
    }
  } else if (response.categoryCounts) {
    const counts: Record<string, number> = {};
    let totalCount = 0;
    for (const cat of meta.categories) {
      const count = response.categoryCounts[String(cat.id)] ?? 0;
      counts[String(cat.id)] = count;
      totalCount += count;
    }
    sidebarCategoryCounts = counts;
    sidebarTotalCount = totalCount;
  } else if (!hasNonCategoryFilter) {
    sidebarCategoryCounts = meta.liveCategoryCounts;
    sidebarTotalCount = meta.liveTotalCount;
  }

  const summaryParts: string[] = [];
  if (filters.category) {
    const cat = meta.categories.find((c) => c.slug === filters.category);
    // A category page's heading is already the category's name; don't repeat it in the summary.
    if (cat && cat.nameTh !== heading) summaryParts.push(cat.nameTh);
  }
  if (filters.dorm) {
    const dorm = meta.dormBuildings.find((d) => d.slug === filters.dorm);
    if (dorm) summaryParts.push(dorm.nameTh);
  }
  const priceLabel = formatPriceRangeLabel(filters.minPrice, filters.maxPrice);
  if (priceLabel) {
    summaryParts.push(priceLabel);
  }
  if (filters.tags && filters.tags.length > 0) {
    for (const tag of filters.tags) {
      summaryParts.push(`#${tag}`);
    }
  }

  const otherDormLabel = otherDormWordText ?? suggestionWordText;
  const isEmpty = !loading && response.items.length === 0;
  const isOutOfRangePage =
    isEmpty && !searchUnavailable && !apiUnavailable && response.total > 0 && currentPage > totalPages;
  // With no results (or no search at all) there is nothing to count or sort.
  const resultsHaveHeader = loading || (!isEmpty && !searchUnavailable);
  const countLabel = `${response.total.toLocaleString("th-TH")} รายการ`;

  const toolbar = (opts: { showMobileFilterButton?: boolean; showSort?: boolean } = {}) => (
    <BrowseToolbarControls
      categories={meta.categories}
      dormBuildings={meta.dormBuildings}
      filters={filters}
      totalResults={loading ? undefined : response.total}
      showMobileFilterButton={opts.showMobileFilterButton}
      showSort={opts.showSort}
    />
  );

  return (
    <>
      {/* Reloads the listings after 5+ minutes away from the tab, or when this cached copy is out of date */}
      {loading ? null : (
        <RefreshOnReturn
          renderedAt={cachedCopy ? nowIso : null}
          twoStepSwr={cachedCopy}
        />
      )}
      <MobileSearchAndCategories
        categories={meta.categories}
        dormBuildings={meta.dormBuildings}
        filters={filters}
        totalResults={loading ? undefined : response.total}
      />

      <div className="mx-auto flex w-full max-w-[1292px] gap-8 px-4 pt-4 md:px-6 md:pt-7">
        <DesktopFilterSidebar
          categories={meta.categories}
          dormBuildings={meta.dormBuildings}
          filters={filters}
          liveCategoryCounts={sidebarCategoryCounts}
          liveTotalCount={sidebarTotalCount}
        />

        <div className="min-w-0 flex-1 flex flex-col gap-4 md:gap-5">
          {/* Mobile results header (1.1 / 1.2). A search with no results, or with search down,
              goes straight to the message: the search bar above already shows the term. */}
          {filters.q ? (
            <>
              <h1 className="sr-only">{heading}</h1>
              {resultsHaveHeader ? (
                <div className="flex items-center justify-between gap-3 md:hidden">
                  {loading ? (
                    <Skeleton className="h-4 w-[150px]" />
                  ) : (
                    <p className="min-w-0 truncate text-[13px] leading-[20px] text-text-muted">
                      พบ {countLabel} สำหรับ “{filters.q}”
                    </p>
                  )}
                  {toolbar({ showMobileFilterButton: false })}
                </div>
              ) : null}
            </>
          ) : (
            <div className="flex items-center justify-between gap-3 md:hidden">
              {/* Wraps rather than truncating: the sort and filter buttons leave little room. */}
              <h1 className="line-clamp-2 min-w-0 text-[17px] leading-[26px] font-semibold text-text">
                {heading}
              </h1>
              {!hasFilters ? <OfflineUpdatedLabel nowIso={nowIso} /> : null}
              {/* The filter button stays with no results: it is how to widen the filters. */}
              {toolbar({ showSort: !isEmpty })}
            </div>
          )}

          {/* Mobile active chips when browsing without search query */}
          {!filters.q && hasFilters ? (
            <ActiveFilterChips
              categories={meta.categories}
              dormBuildings={meta.dormBuildings}
              filters={filters}
              skipCategory
              className="md:hidden"
            />
          ) : null}

          {/* Desktop results header (1.6 / 1.8 / 1.9 / 1.10) */}
          <div className="hidden items-center justify-between gap-4 md:flex">
            <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
              <h1 className="text-[20px] leading-[30px] font-semibold text-text">{heading}</h1>
              {loading ? (
                <Skeleton className="h-4 w-[220px] self-center" />
              ) : searchUnavailable ? (
                summaryParts.length > 0 ? (
                  <p className="text-[15px] leading-[22px] text-text-muted">
                    {summaryParts.join(" · ")}
                  </p>
                ) : null
              ) : filters.q || hasFilters ? (
                <p className="text-[15px] leading-[22px] text-text-muted">
                  {[...summaryParts, countLabel].join(" · ")}
                </p>
              ) : (
                <OfflineUpdatedLabel nowIso={nowIso} />
              )}
            </div>

            {resultsHaveHeader ? toolbar() : null}
          </div>

          {/* Desktop removable tag chips (sidebar covers category/dorm/price) */}
          {filters.tags && filters.tags.length > 0 ? (
            <ActiveFilterChips
              categories={meta.categories}
              dormBuildings={meta.dormBuildings}
              filters={filters}
              tagsOnly
              className="hidden md:flex"
            />
          ) : null}

          {searchUnavailable ? (
            <>
              <EmptyMessage
                title={searchUnavailableTitle(filters.q ?? "")}
                body={SEARCH_UNAVAILABLE_BODY}
                actions={
                  <>
                    <Link
                      href={buildFilterHref(filters)}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      ลองใหม่
                    </Link>
                    <Link
                      href={buildFilterHref({ ...filters, q: undefined, sort: "newest", page: 1 })}
                      className={buttonClasses({ variant: "ghost", size: "sm" })}
                    >
                      ดูโดยไม่ใช้คำค้น
                    </Link>
                  </>
                }
              />
              {response.items.length > 0 ? (
                <>
                  <div role="presentation" className="h-px bg-border" />
                  <h2 className="text-[17px] leading-[26px] font-semibold text-text">
                    {SEARCH_UNAVAILABLE_FALLBACK_HEADING}
                  </h2>
                </>
              ) : null}
            </>
          ) : null}

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-6">
              {Array.from({ length: 8 }).map((_, i) => (
                <ItemCardSkeleton key={i} />
              ))}
            </div>
          ) : response.items.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-6">
                {response.items.map((item, idx) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    dorm={item.dormBuildingId ? dormById.get(item.dormBuildingId) : null}
                    nowIso={nowIso}
                    priority={idx < 8}
                  />
                ))}
              </div>

              {totalPages > 1 ? (
                <nav
                  aria-label="แบ่งหน้าผลลัพธ์"
                  className="mt-4 flex items-center justify-center gap-3"
                >
                  {currentPage > 1 ? (
                    <Link
                      href={buildFilterHref({ ...filters, page: currentPage - 1 })}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      ก่อนหน้า
                    </Link>
                  ) : (
                    <span
                      aria-disabled="true"
                      className={buttonClasses({
                        variant: "secondary",
                        size: "sm",
                        className: "opacity-45 pointer-events-none",
                      })}
                    >
                      ก่อนหน้า
                    </span>
                  )}
                  <span className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                    หน้า {currentPage} จาก {totalPages}
                  </span>
                  {currentPage < totalPages ? (
                    <Link
                      href={buildFilterHref({ ...filters, page: currentPage + 1 })}
                      className={buttonClasses({ variant: "secondary", size: "sm" })}
                    >
                      ถัดไป
                    </Link>
                  ) : (
                    <span
                      aria-disabled="true"
                      className={buttonClasses({
                        variant: "secondary",
                        size: "sm",
                        className: "opacity-45 pointer-events-none",
                      })}
                    >
                      ถัดไป
                    </span>
                  )}
                </nav>
              ) : null}
            </>
          ) : searchUnavailable ? null : isOutOfRangePage ? (
            <EmptyMessage
              title={`ไม่มีรายการในหน้า ${currentPage.toLocaleString("th-TH")}`}
              body={`มีผลลัพธ์ทั้งหมด ${response.total.toLocaleString("th-TH")} รายการ (สูงสุดหน้า ${totalPages.toLocaleString("th-TH")})`}
              actions={
                <>
                  <Link
                    href={buildFilterHref({ ...filters, page: 1 })}
                    className={buttonClasses({ variant: "secondary", size: "sm" })}
                  >
                    ไปหน้าแรก
                  </Link>
                  {totalPages > 1 ? (
                    <Link
                      href={buildFilterHref({ ...filters, page: totalPages })}
                      className={buttonClasses({ variant: "ghost", size: "sm" })}
                    >
                      ไปหน้าสุดท้าย ({totalPages.toLocaleString("th-TH")})
                    </Link>
                  ) : null}
                </>
              }
            />
          ) : (
            <>
              <EmptyMessage
                title={
                  apiUnavailable
                    ? "ยังโหลดรายการประกาศไม่ได้ในขณะนี้"
                    : filters.q
                      ? `ไม่พบ “${filters.q}”`
                      : "ยังไม่มีประกาศที่ตรงกับตัวกรองนี้"
                }
                body={
                  apiUnavailable
                    ? "กรุณาลองใหม่อีกครั้งเมื่อระบบกลับมาพร้อมใช้งาน"
                    : suggestionWordText
                      ? `ลองใช้คำค้นที่สั้นลง เช่น “${suggestionWordText}” หรือล้างตัวกรองบางรายการ`
                      : "ลองใช้คำค้นที่สั้นลง หรือล้างตัวกรองบางรายการ"
                }
                actions={
                  apiUnavailable || (!hasFilters && !filters.q && !suggestionWordText) ? null : (
                    <>
                      {hasFilters ? (
                        <Link
                          href={buildFilterHref({ q: filters.q })}
                          className={buttonClasses({ variant: "secondary", size: "sm" })}
                        >
                          ล้างตัวกรอง
                        </Link>
                      ) : filters.q ? (
                        <Link
                          href="/"
                          className={buttonClasses({ variant: "secondary", size: "sm" })}
                        >
                          ดูประกาศทั้งหมด
                        </Link>
                      ) : null}
                      {suggestionWordText ? (
                        <Link
                          href={buildFilterHref({
                            ...filters,
                            q: suggestionWordText,
                            page: 1,
                          })}
                          className={buttonClasses({ variant: "ghost", size: "sm" })}
                        >
                          ค้นหา “{suggestionWordText}”
                        </Link>
                      ) : null}
                    </>
                  )
                }
              />

              {/* The same search in other dorms: up to 4 cards, the 3rd and 4th hidden below md */}
              {otherDormLabel && otherDormItems.length > 0 ? (
                <>
                  <div role="presentation" className="h-px bg-border" />
                  <section className="flex flex-col gap-4 md:gap-5">
                    <h2 className="text-[17px] leading-[26px] font-semibold text-text">
                      {otherDormLabel}ในตึกอื่น
                    </h2>
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-6">
                      {otherDormItems.slice(0, 4).map((item, idx) => (
                        <ItemCard
                          key={item.id}
                          item={item}
                          dorm={item.dormBuildingId ? dormById.get(item.dormBuildingId) : null}
                          nowIso={nowIso}
                          priority={idx < 2}
                          className={idx >= 2 ? "hidden md:flex" : ""}
                        />
                      ))}
                    </div>
                  </section>
                </>
              ) : null}
            </>
          )}
        </div>
      </div>
    </>
  );
}

/** Centred message in place of results: no results, search down, or listings unavailable. */
function EmptyMessage({
  title,
  body,
  actions,
}: {
  title: string;
  body: string;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 pt-6 pb-2 text-center md:pt-12 md:pb-8">
      <div className="flex h-[72px] w-[72px] items-center justify-center rounded-full bg-surface-muted text-text-subtle">
        <Search className="h-8 w-8" aria-hidden="true" />
      </div>
      <h2 className="text-[17px] leading-[26px] font-semibold text-text">{title}</h2>
      <p className="max-w-[560px] text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
        {body}
      </p>
      {actions ? (
        <div className="flex flex-wrap items-center justify-center gap-2 pt-2">{actions}</div>
      ) : null}
    </div>
  );
}
