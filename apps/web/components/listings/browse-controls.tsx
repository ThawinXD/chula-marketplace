"use client";

import type { BrowseSort, Lookup } from "@chula-marketplace/shared";
import { ArrowUpDown, Check, Search, SlidersHorizontal, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Button } from "@/components/ui/button";
import { Chip, chipClasses } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/dialog";
import { SORT_LABELS } from "@/lib/copy/errors";

export interface ActiveFilters {
  q?: string;
  category?: string;
  dorm?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: BrowseSort;
  page?: number;
}

export function buildFilterHref(next: ActiveFilters): string {
  const q = next.q?.trim() || undefined;
  const hasSecondaryFilters =
    Boolean(next.dorm) ||
    next.minPrice !== undefined ||
    next.maxPrice !== undefined ||
    Boolean(next.sort && next.sort !== (q ? "relevance" : "newest")) ||
    Boolean(next.page && next.page > 1);

  if (!q && !hasSecondaryFilters) {
    return next.category ? `/c/${encodeURIComponent(next.category)}` : "/";
  }

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (next.category) params.set("category", next.category);
  if (next.dorm) params.set("dorm", next.dorm);
  if (next.minPrice !== undefined) params.set("minPrice", String(next.minPrice));
  if (next.maxPrice !== undefined) params.set("maxPrice", String(next.maxPrice));
  if (next.sort) params.set("sort", next.sort);
  if (next.page && next.page > 1) params.set("page", String(next.page));

  const base = q ? "/search" : "/browse";
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/**
 * Mobile search input + horizontally scrolling category chip strip (uses shortNameTh).
 */
export function MobileSearchAndCategories({
  categories,
  filters,
}: {
  categories: readonly Lookup[];
  filters: ActiveFilters;
}) {
  const router = useRouter();
  const { isOffline, isSearchDegraded } = useSiteStatus();
  const [query, setQuery] = useState(filters.q ?? "");
  const [prevFilterQ, setPrevFilterQ] = useState(filters.q);

  if (prevFilterQ !== filters.q) {
    setPrevFilterQ(filters.q);
    setQuery(filters.q ?? "");
  }

  const searchDisabled = isOffline || isSearchDegraded;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (searchDisabled) return;
    router.push(
      buildFilterHref({
        ...filters,
        q: query.trim() || undefined,
        page: 1,
      }),
    );
  }

  return (
    <div className="border-b border-border bg-surface px-4 pb-3 pt-2.5 md:hidden">
      <form onSubmit={onSubmit} role="search">
        <div
          className={[
            "flex h-11 items-center gap-2 rounded-[12px] bg-surface-muted px-3.5",
            searchDisabled ? "opacity-60" : "",
          ].join(" ")}
        >
          <Search className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            disabled={searchDisabled}
            placeholder={
              isSearchDegraded ? "ค้นหาไม่ได้ชั่วคราว" : "ค้นหา เช่น พัดลม ตู้เย็น หนังสือแคล"
            }
            aria-label="ค้นหาประกาศ"
            className="h-full w-full bg-transparent text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none disabled:cursor-not-allowed"
          />
          {query && !searchDisabled ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="ล้างคำค้นหา"
              className="text-text-subtle hover:text-text cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      </form>

      {/* Scrolling category row: uses shortNameTh; links still work during outages via cached / and /c/[slug] */}
      <div className="no-scrollbar -mx-4 mt-2.5 flex gap-2 overflow-x-auto px-4">
        <Link
          href={isOffline ? "/" : buildFilterHref({ ...filters, category: undefined, page: 1 })}
          className={chipClasses(!filters.category)}
        >
          ทั้งหมด
        </Link>
        {categories.map((cat) => (
          <Link
            key={cat.id}
            href={
              isOffline
                ? `/c/${encodeURIComponent(cat.slug)}`
                : buildFilterHref({ ...filters, category: cat.slug, page: 1 })
            }
            className={chipClasses(filters.category === cat.slug)}
          >
            {cat.shortNameTh}
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * Desktop 260px filter sidebar (uses full nameTh labels).
 */
export function DesktopFilterSidebar({
  categories,
  dormBuildings,
  filters,
}: {
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
}) {
  const router = useRouter();
  const { isOffline } = useSiteStatus();
  const [minPrice, setMinPrice] = useState(
    filters.minPrice !== undefined ? String(filters.minPrice) : "",
  );
  const [maxPrice, setMaxPrice] = useState(
    filters.maxPrice !== undefined ? String(filters.maxPrice) : "",
  );
  const [prevRange, setPrevRange] = useState({
    min: filters.minPrice,
    max: filters.maxPrice,
  });

  if (prevRange.min !== filters.minPrice || prevRange.max !== filters.maxPrice) {
    setPrevRange({ min: filters.minPrice, max: filters.maxPrice });
    setMinPrice(filters.minPrice !== undefined ? String(filters.minPrice) : "");
    setMaxPrice(filters.maxPrice !== undefined ? String(filters.maxPrice) : "");
  }

  function applyPrice(e: React.FormEvent) {
    e.preventDefault();
    if (isOffline) return;
    const min = minPrice.trim() !== "" ? Number.parseInt(minPrice.trim(), 10) : undefined;
    const max = maxPrice.trim() !== "" ? Number.parseInt(maxPrice.trim(), 10) : undefined;
    router.push(
      buildFilterHref({
        ...filters,
        minPrice: Number.isFinite(min) && (min as number) >= 0 ? min : undefined,
        maxPrice: Number.isFinite(max) && (max as number) >= 0 ? max : undefined,
        page: 1,
      }),
    );
  }

  const hasAnyFilter =
    Boolean(filters.category) ||
    Boolean(filters.dorm) ||
    filters.minPrice !== undefined ||
    filters.maxPrice !== undefined;

  return (
    <aside aria-label="ตัวกรองประกาศ" className="hidden w-[260px] shrink-0 md:flex md:flex-col md:gap-6">
      {/* Categories — always clickable via ISR routes even when offline */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] leading-[24px] font-medium text-text">หมวดหมู่</h2>
        <ul className="flex flex-col gap-0.5">
          <li>
            <Link
              href={isOffline ? "/" : buildFilterHref({ ...filters, category: undefined, page: 1 })}
              className={[
                "flex min-h-[40px] items-center rounded-[10px] px-3 py-1.5 text-[15px] leading-[24px] transition-colors",
                !filters.category
                  ? "bg-primary-soft font-medium text-primary"
                  : "text-text hover:bg-surface-muted",
              ].join(" ")}
            >
              ทุกหมวดหมู่
            </Link>
          </li>
          {categories.map((cat) => {
            const active = filters.category === cat.slug;
            return (
              <li key={cat.id}>
                <Link
                  href={
                    isOffline
                      ? `/c/${encodeURIComponent(cat.slug)}`
                      : buildFilterHref({ ...filters, category: cat.slug, page: 1 })
                  }
                  className={[
                    "flex min-h-[40px] items-center rounded-[10px] px-3 py-1.5 text-[15px] leading-[24px] transition-colors",
                    active
                      ? "bg-primary-soft font-medium text-primary"
                      : "text-text hover:bg-surface-muted",
                  ].join(" ")}
                >
                  {cat.nameTh}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Dorm buildings */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] leading-[24px] font-medium text-text">ตึก</h2>
        <div className="flex flex-wrap gap-1.5">
          {dormBuildings.map((dorm) => {
            const active = filters.dorm === dorm.slug;
            return (
              <Chip
                key={dorm.id}
                selected={active}
                disabled={isOffline}
                onClick={() =>
                  router.push(
                    buildFilterHref({
                      ...filters,
                      dorm: active ? undefined : dorm.slug,
                      page: 1,
                    }),
                  )
                }
              >
                {dorm.nameTh}
              </Chip>
            );
          })}
        </div>
      </section>

      {/* Price range */}
      <section className="flex flex-col gap-2">
        <h2 className="text-[15px] leading-[24px] font-medium text-text">ช่วงราคา (บาท)</h2>
        <form onSubmit={applyPrice} className="flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="number"
              min={0}
              max={1000000}
              inputMode="numeric"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              disabled={isOffline}
              placeholder="ต่ำสุด"
              aria-label="ราคาต่ำสุด"
              className="h-11 rounded-[10px] border border-border bg-surface px-3 text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:border-primary focus:outline-none disabled:bg-surface-muted disabled:opacity-60"
            />
            <input
              type="number"
              min={0}
              max={1000000}
              inputMode="numeric"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              disabled={isOffline}
              placeholder="สูงสุด"
              aria-label="ราคาสูงสุด"
              className="h-11 rounded-[10px] border border-border bg-surface px-3 text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:border-primary focus:outline-none disabled:bg-surface-muted disabled:opacity-60"
            />
          </div>
          <div className="flex items-center gap-2">
            <Button type="submit" variant="secondary" size="sm" disabled={isOffline}>
              ใช้ช่วงราคา
            </Button>
            {hasAnyFilter && !isOffline ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  router.push(buildFilterHref({ q: filters.q, sort: filters.sort }))
                }
              >
                ล้างตัวกรอง
              </Button>
            ) : null}
          </div>
        </form>
      </section>
    </aside>
  );
}

/**
 * Toolbar controls: Mobile Filter Sheet trigger + Responsive Sort Menu (1.3 & 1.7).
 */
export function BrowseToolbarControls({
  categories,
  dormBuildings,
  filters,
}: {
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
}) {
  const router = useRouter();
  const { isOffline } = useSiteStatus();
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);

  // Draft state inside mobile filter sheet
  const [draftCategory, setDraftCategory] = useState(filters.category ?? "");
  const [draftDorm, setDraftDorm] = useState(filters.dorm ?? "");
  const [draftMin, setDraftMin] = useState(
    filters.minPrice !== undefined ? String(filters.minPrice) : "",
  );
  const [draftMax, setDraftMax] = useState(
    filters.maxPrice !== undefined ? String(filters.maxPrice) : "",
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!sortOpen || isMobile) return;
    const onPointerDown = (e: MouseEvent) => {
      if (sortRef.current && !sortRef.current.contains(e.target as Node)) {
        setSortOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSortOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [sortOpen, isMobile]);

  const effectiveSort: BrowseSort = filters.sort ?? (filters.q ? "relevance" : "newest");
  const sortOptions: BrowseSort[] = filters.q
    ? ["relevance", "newest", "price_asc", "price_desc"]
    : ["newest", "price_asc", "price_desc"];

  const activeFilterCount =
    (filters.category ? 1 : 0) +
    (filters.dorm ? 1 : 0) +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0);

  function openFilterSheet() {
    if (isOffline) return;
    setDraftCategory(filters.category ?? "");
    setDraftDorm(filters.dorm ?? "");
    setDraftMin(filters.minPrice !== undefined ? String(filters.minPrice) : "");
    setDraftMax(filters.maxPrice !== undefined ? String(filters.maxPrice) : "");
    setFilterOpen(true);
  }

  function applyMobileFilters() {
    const min = draftMin.trim() !== "" ? Number.parseInt(draftMin.trim(), 10) : undefined;
    const max = draftMax.trim() !== "" ? Number.parseInt(draftMax.trim(), 10) : undefined;
    setFilterOpen(false);
    router.push(
      buildFilterHref({
        ...filters,
        category: draftCategory || undefined,
        dorm: draftDorm || undefined,
        minPrice: Number.isFinite(min) && (min as number) >= 0 ? min : undefined,
        maxPrice: Number.isFinite(max) && (max as number) >= 0 ? max : undefined,
        page: 1,
      }),
    );
  }

  function selectSort(nextSort: BrowseSort) {
    setSortOpen(false);
    router.push(buildFilterHref({ ...filters, sort: nextSort, page: 1 }));
  }

  const sortMenuList = (
    <ul role="listbox" aria-label="เรียงลำดับ" className="flex flex-col py-1">
      {sortOptions.map((option) => {
        const selected = option === effectiveSort;
        return (
          <li key={option} role="option" aria-selected={selected}>
            <button
              type="button"
              onClick={() => selectSort(option)}
              className={[
                "flex min-h-[48px] w-full items-center justify-between gap-3 rounded-[10px] px-3.5 text-left text-[15px] leading-[22px] font-medium transition-colors cursor-pointer",
                selected ? "bg-primary-soft text-primary" : "text-text hover:bg-surface-muted",
              ].join(" ")}
            >
              <span>{SORT_LABELS[option]}</span>
              {selected ? <Check className="h-5 w-5 text-primary" /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="flex items-center gap-2">
      {/* Mobile filter sheet trigger */}
      <button
        type="button"
        disabled={isOffline}
        onClick={openFilterSheet}
        className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[13px] leading-[18px] font-medium text-text hover:bg-surface-muted disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer md:hidden"
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        <span>ตัวกรอง</span>
        {activeFilterCount > 0 ? (
          <span className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold text-on-primary">
            {activeFilterCount}
          </span>
        ) : null}
      </button>

      {/* Sort dropdown button */}
      <div ref={sortRef} className="relative">
        <button
          type="button"
          disabled={isOffline}
          aria-haspopup="listbox"
          aria-expanded={sortOpen}
          onClick={() => setSortOpen((prev) => !prev)}
          className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-border bg-surface px-3 text-[13px] leading-[18px] font-medium text-text hover:bg-surface-muted disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer md:h-[38px] md:px-3.5 md:text-[15px] md:leading-[22px]"
        >
          <ArrowUpDown className="h-4 w-4" aria-hidden="true" />
          <span>{SORT_LABELS[effectiveSort]}</span>
        </button>

        {sortOpen && !isMobile ? (
          <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[220px] rounded-[14px] border border-border bg-surface p-1.5 shadow-lg">
            {sortMenuList}
          </div>
        ) : null}
      </div>

      {isMobile ? (
        <Sheet open={sortOpen} onClose={() => setSortOpen(false)} title="เรียงลำดับ">
          {sortMenuList}
        </Sheet>
      ) : null}

      {/* Mobile Filter Sheet (1.3): uses shortNameTh inside titled Category and Dorm groups */}
      <Sheet
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="ตัวกรอง"
        footer={
          <div className="flex items-center gap-3">
            <Button
              variant="secondary"
              size="lg"
              onClick={() => {
                setDraftCategory("");
                setDraftDorm("");
                setDraftMin("");
                setDraftMax("");
              }}
            >
              ล้างทั้งหมด
            </Button>
            <Button variant="primary" size="lg" fullWidth onClick={applyMobileFilters}>
              ดูประกาศ
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-2.5">
            <h3 className="text-[14px] leading-[20px] font-semibold text-text">หมวดหมู่</h3>
            <div className="flex flex-wrap gap-2">
              <Chip selected={draftCategory === ""} onClick={() => setDraftCategory("")}>
                ทั้งหมด
              </Chip>
              {categories.map((cat) => (
                <Chip
                  key={cat.id}
                  selected={draftCategory === cat.slug}
                  onClick={() =>
                    setDraftCategory(draftCategory === cat.slug ? "" : cat.slug)
                  }
                >
                  {cat.shortNameTh}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <h3 className="text-[14px] leading-[20px] font-semibold text-text">ตึก</h3>
            <div className="flex flex-wrap gap-2">
              <Chip selected={draftDorm === ""} onClick={() => setDraftDorm("")}>
                ทุกตึก
              </Chip>
              {dormBuildings.map((dorm) => (
                <Chip
                  key={dorm.id}
                  selected={draftDorm === dorm.slug}
                  onClick={() => setDraftDorm(draftDorm === dorm.slug ? "" : dorm.slug)}
                >
                  {dorm.shortNameTh}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <h3 className="text-[14px] leading-[20px] font-semibold text-text">ช่วงราคา (บาท)</h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                min={0}
                max={1000000}
                inputMode="numeric"
                value={draftMin}
                onChange={(e) => setDraftMin(e.target.value)}
                placeholder="ต่ำสุด"
                aria-label="ราคาต่ำสุด"
                className="h-11 rounded-[12px] border border-border bg-surface px-3.5 text-[15px] text-text placeholder:text-text-subtle focus:border-primary focus:outline-none"
              />
              <input
                type="number"
                min={0}
                max={1000000}
                inputMode="numeric"
                value={draftMax}
                onChange={(e) => setDraftMax(e.target.value)}
                placeholder="สูงสุด"
                aria-label="ราคาสูงสุด"
                className="h-11 rounded-[12px] border border-border bg-surface px-3.5 text-[15px] text-text placeholder:text-text-subtle focus:border-primary focus:outline-none"
              />
            </div>
          </div>
        </div>
      </Sheet>
    </div>
  );
}

/**
 * Active filter chips (1.2) — uses full nameTh so mixed category/dorm chips stay unambiguous.
 */
export function ActiveFilterChips({
  categories,
  dormBuildings,
  filters,
}: {
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
}) {
  const { isOffline } = useSiteStatus();
  if (isOffline) return null;

  const chips: Array<{ key: string; label: string; removeHref: string }> = [];

  if (filters.category) {
    const cat = categories.find((c) => c.slug === filters.category);
    if (cat) {
      chips.push({
        key: "category",
        label: cat.nameTh,
        removeHref: buildFilterHref({ ...filters, category: undefined, page: 1 }),
      });
    }
  }
  if (filters.dorm) {
    const dorm = dormBuildings.find((d) => d.slug === filters.dorm);
    if (dorm) {
      chips.push({
        key: "dorm",
        label: dorm.nameTh,
        removeHref: buildFilterHref({ ...filters, dorm: undefined, page: 1 }),
      });
    }
  }
  if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
    const label =
      filters.minPrice !== undefined && filters.maxPrice !== undefined
        ? `฿${filters.minPrice.toLocaleString("th-TH")}–฿${filters.maxPrice.toLocaleString("th-TH")}`
        : filters.minPrice !== undefined
          ? `ตั้งแต่ ฿${filters.minPrice.toLocaleString("th-TH")}`
          : `ไม่เกิน ฿${(filters.maxPrice as number).toLocaleString("th-TH")}`;
    chips.push({
      key: "price",
      label,
      removeHref: buildFilterHref({
        ...filters,
        minPrice: undefined,
        maxPrice: undefined,
        page: 1,
      }),
    });
  }

  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chips.map((chip) => (
        <Link
          key={chip.key}
          href={chip.removeHref}
          className="inline-flex h-8 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-[13px] leading-[18px] font-medium text-primary hover:bg-primary/15 transition-colors md:h-9 md:text-[15px] md:leading-[22px]"
        >
          <span>{chip.label}</span>
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}
