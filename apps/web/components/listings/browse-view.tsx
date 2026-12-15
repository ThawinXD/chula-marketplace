import type { BrowseResponse, ItemCard as ItemCardData, MetaResponse } from "@chula-marketplace/shared";
import { AlertTriangle, SearchX } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import {
  buildFilterHref,
  formatPriceRangeLabel,
  type ActiveFilters,
} from "@/lib/browse-query";
import { DEGRADED_SEARCH_COPY } from "@/lib/copy/errors";
import {
  ActiveFilterChips,
  BrowseToolbarControls,
  DesktopFilterSidebar,
  MobileSearchAndCategories,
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

  const summaryParts: string[] = [];
  if (filters.category) {
    const cat = meta.categories.find((c) => c.slug === filters.category);
    if (cat) summaryParts.push(cat.nameTh);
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

  return (
    <>
      <MobileSearchAndCategories categories={meta.categories} filters={filters} />

      <div className="mx-auto flex w-full max-w-[1244px] gap-8 px-4 pt-4 md:px-6 md:pt-7">
        <DesktopFilterSidebar
          categories={meta.categories}
          dormBuildings={meta.dormBuildings}
          filters={filters}
        />

        <div className="min-w-0 flex-1 flex flex-col gap-4">
          {searchUnavailable ? (
            <div className="rounded-[16px] border border-border bg-warning-soft/60 p-4">
              <div className="flex items-start gap-2.5 text-warning">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
                <div className="flex-1">
                  <p className="text-[15px] leading-[22px] font-semibold">
                    {DEGRADED_SEARCH_COPY}
                  </p>
                  <p className="mt-1 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                    ไม่สามารถค้นหาคำว่า “{filters.q}” ได้ในขณะนี้ แสดงประกาศตามตัวกรองอื่นแทน
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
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
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <h1 className="text-[20px] leading-[30px] font-semibold text-text">
                {searchUnavailable ? "ประกาศตามตัวกรองนี้" : heading}
              </h1>
              {filters.q || hasFilters ? (
                <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                  {[
                    ...summaryParts,
                    `พบ ${response.total.toLocaleString("th-TH")} รายการ`,
                  ].join(" · ")}
                </p>
              ) : null}
            </div>

            <BrowseToolbarControls
              categories={meta.categories}
              dormBuildings={meta.dormBuildings}
              filters={filters}
            />
          </div>

          <ActiveFilterChips
            categories={meta.categories}
            dormBuildings={meta.dormBuildings}
            filters={filters}
          />

          {response.items.length > 0 ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-4">
                {response.items.map((item, idx) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    dorm={item.dormBuildingId ? dormById.get(item.dormBuildingId) : null}
                    nowIso={nowIso}
                    priority={idx < 4}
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
          ) : (
            <div className="flex flex-col items-center rounded-[16px] border border-border bg-surface px-6 py-12 text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-text-muted">
                <SearchX className="h-6 w-6" aria-hidden="true" />
              </div>
              <h2 className="mt-3 text-[17px] leading-[26px] font-semibold text-text">
                {apiUnavailable
                  ? "ยังโหลดรายการประกาศไม่ได้ในขณะนี้"
                  : filters.q
                    ? `ไม่พบประกาศสำหรับ “${filters.q}”`
                    : "ยังไม่มีประกาศที่ตรงกับตัวกรองนี้"}
              </h2>
              <p className="mt-1 max-w-[360px] text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
                {apiUnavailable
                  ? "กรุณาลองใหม่อีกครั้งเมื่อระบบกลับมาพร้อมใช้งาน"
                  : "ลองใช้คำค้นที่สั้นลง หรือล้างตัวกรองบางส่วนออก"}
              </p>

              {!apiUnavailable ? (
                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  {suggestionWordText ? (
                    <Link
                      href={buildFilterHref({
                        ...filters,
                        q: suggestionWordText,
                        page: 1,
                      })}
                      className={buttonClasses({ variant: "primary", size: "sm" })}
                    >
                      ค้นหา “{suggestionWordText}”
                    </Link>
                  ) : null}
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
                </div>
              ) : null}
            </div>
          )}

          {/* Empty-search fallback in other dorms: always render up to 4 cards, hide 3rd & 4th below md in CSS */}
          {response.items.length === 0 && otherDormLabel && otherDormItems.length > 0 ? (
            <section className="mt-4 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[17px] leading-[26px] font-semibold text-text">
                  {otherDormLabel}ในตึกอื่น
                </h2>
                <Link
                  href={buildFilterHref({
                    ...filters,
                    q: otherDormLabel,
                    dorm: undefined,
                    page: 1,
                  })}
                  className="text-[13px] leading-[18px] font-medium text-primary hover:underline md:text-[15px] md:leading-[22px]"
                >
                  ดูทั้งหมด
                </Link>
              </div>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
                {otherDormItems.slice(0, 4).map((item, idx) => (
                  <ItemCard
                    key={item.id}
                    item={item}
                    dorm={item.dormBuildingId ? dormById.get(item.dormBuildingId) : null}
                    nowIso={nowIso}
                    className={idx >= 2 ? "hidden md:flex" : ""}
                  />
                ))}
              </div>
            </section>
          ) : null}
        </div>
      </div>
    </>
  );
}
