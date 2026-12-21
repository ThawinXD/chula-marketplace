"use client";

import type { BrowseSort, Lookup } from "@chula-marketplace/shared";
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { MobileBannerSlot } from "@/components/layout/banner-placement";
import {
  SearchSuggestionsList,
  useSearchSuggestions,
} from "@/components/layout/search-suggestions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Button } from "@/components/ui/button";
import { Chip, chipClasses } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/dialog";
import {
  buildFilterHref,
  formatPriceRangeLabel,
  parsePriceRangeInput,
  type ActiveFilters,
} from "@/lib/browse-query";
import { SORT_LABELS } from "@/lib/copy/errors";
import { formatUpdatedAgoThai } from "@/lib/format";

function countActiveFilters(filters: ActiveFilters): number {
  return (
    (filters.category ? 1 : 0) +
    (filters.dorm ? 1 : 0) +
    (filters.tags?.length ?? 0) +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0)
  );
}

function getEffectiveSort(filters: ActiveFilters): {
  defaultSort: BrowseSort;
  effectiveSort: BrowseSort;
  sortOptions: BrowseSort[];
} {
  const defaultSort: BrowseSort = filters.q ? "relevance" : "newest";
  const effectiveSort: BrowseSort =
    filters.sort && !(filters.sort === "relevance" && !filters.q)
      ? filters.sort
      : defaultSort;
  const sortOptions: BrowseSort[] = filters.q
    ? ["relevance", "newest", "price_asc", "price_desc"]
    : ["newest", "price_asc", "price_desc"];
  return { defaultSort, effectiveSort, sortOptions };
}

function getFilterChipEntries(
  categories: readonly Lookup[],
  dormBuildings: readonly Lookup[],
  filters: ActiveFilters,
  tagsOnly = false,
): Array<{ key: string; label: string; removeHref: string }> {
  const chips: Array<{ key: string; label: string; removeHref: string }> = [];

  if (!tagsOnly) {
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
    const priceLabel = formatPriceRangeLabel(filters.minPrice, filters.maxPrice);
    if (priceLabel) {
      chips.push({
        key: "price",
        label: priceLabel,
        removeHref: buildFilterHref({
          ...filters,
          minPrice: undefined,
          maxPrice: undefined,
          page: 1,
        }),
      });
    }
  }

  if (filters.tags && filters.tags.length > 0) {
    for (const tag of filters.tags) {
      const remaining = filters.tags.filter((t) => t !== tag);
      chips.push({
        key: `tag:${tag}`,
        label: `#${tag}`,
        removeHref: buildFilterHref({
          ...filters,
          tags: remaining.length > 0 ? remaining : undefined,
          page: 1,
        }),
      });
    }
  }

  return chips;
}

function FilterTriggerPill({
  activeFilterCount,
  disabled,
  onClick,
}: {
  activeFilterCount: number;
  disabled: boolean;
  onClick: () => void;
}) {
  const hasFilters = activeFilterCount > 0;
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={[
        "inline-flex h-[34px] shrink-0 items-center gap-1.5 rounded-full border px-[13px] text-[13px] leading-[18px] font-medium whitespace-nowrap transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer md:hidden",
        hasFilters
          ? "border-primary bg-primary-soft text-primary"
          : "border-border bg-surface text-text hover:bg-surface-muted",
      ].join(" ")}
    >
      <SlidersHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{hasFilters ? `ตัวกรอง (${activeFilterCount})` : "ตัวกรอง"}</span>
    </button>
  );
}

function FilterSheet({
  open,
  onClose,
  categories,
  dormBuildings,
  filters,
  totalResults,
}: {
  open: boolean;
  onClose: () => void;
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
  totalResults?: number;
}) {
  const router = useRouter();
  const minInputId = useId();
  const maxInputId = useId();
  const { defaultSort, effectiveSort, sortOptions } = getEffectiveSort(filters);

  const [draftCategory, setDraftCategory] = useState(filters.category ?? "");
  const [draftDorm, setDraftDorm] = useState(filters.dorm ?? "");
  const [draftTags, setDraftTags] = useState<string[]>(filters.tags ?? []);
  const [draftMin, setDraftMin] = useState(
    filters.minPrice !== undefined ? String(filters.minPrice) : "",
  );
  const [draftMax, setDraftMax] = useState(
    filters.maxPrice !== undefined ? String(filters.maxPrice) : "",
  );
  const [draftSort, setDraftSort] = useState<BrowseSort>(effectiveSort);
  const [draftPriceError, setDraftPriceError] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open && !prevOpen) {
    setPrevOpen(true);
    setDraftCategory(filters.category ?? "");
    setDraftDorm(filters.dorm ?? "");
    setDraftTags(filters.tags ?? []);
    setDraftMin(filters.minPrice !== undefined ? String(filters.minPrice) : "");
    setDraftMax(filters.maxPrice !== undefined ? String(filters.maxPrice) : "");
    setDraftSort(effectiveSort);
    setDraftPriceError(null);
  } else if (!open && prevOpen) {
    setPrevOpen(false);
  }

  const appliedMin = filters.minPrice !== undefined ? String(filters.minPrice) : "";
  const appliedMax = filters.maxPrice !== undefined ? String(filters.maxPrice) : "";
  const appliedTags = filters.tags ?? [];
  const isDirty =
    draftCategory !== (filters.category ?? "") ||
    draftDorm !== (filters.dorm ?? "") ||
    draftMin.trim() !== appliedMin ||
    draftMax.trim() !== appliedMax ||
    draftSort !== effectiveSort ||
    draftTags.length !== appliedTags.length ||
    draftTags.some((t, i) => t !== appliedTags[i]);

  function clearDraft() {
    setDraftCategory("");
    setDraftDorm("");
    setDraftTags([]);
    setDraftMin("");
    setDraftMax("");
    setDraftSort(defaultSort);
    setDraftPriceError(null);
  }

  function applyMobileFilters() {
    const result = parsePriceRangeInput(draftMin, draftMax);
    if (!result.ok) {
      setDraftPriceError(result.error);
      return;
    }
    setDraftPriceError(null);
    onClose();
    router.push(
      buildFilterHref({
        ...filters,
        category: draftCategory || undefined,
        dorm: draftDorm || undefined,
        tags: draftTags.length > 0 ? draftTags : undefined,
        minPrice: result.minPrice,
        maxPrice: result.maxPrice,
        sort: draftSort,
        page: 1,
      }),
    );
  }

  const submitLabel =
    !isDirty && totalResults !== undefined
      ? `แสดง ${totalResults.toLocaleString("th-TH")} รายการ`
      : "ดูประกาศ";

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="ตัวกรอง"
      titleSize="lg"
      hideCloseButton
      headerDivider={false}
      footerDivider={false}
      headerAction={
        <button
          type="button"
          onClick={clearDraft}
          className="text-[13px] leading-[18px] font-medium text-primary hover:underline cursor-pointer"
        >
          ล้างทั้งหมด
        </button>
      }
      footer={
        <Button variant="primary" size="lg" fullWidth onClick={applyMobileFilters}>
          {submitLabel}
        </Button>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-2.5">
          <h3 className="text-[15px] leading-[24px] font-medium text-text">หมวดหมู่</h3>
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
          <h3 className="text-[15px] leading-[24px] font-medium text-text">ตึก</h3>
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

        {draftTags.length > 0 ? (
          <div className="flex flex-col gap-2.5">
            <h3 className="text-[15px] leading-[24px] font-medium text-text">แท็กที่เลือก</h3>
            <div className="flex flex-wrap gap-2">
              {draftTags.map((tag) => (
                <Chip
                  key={tag}
                  selected
                  onClick={() => setDraftTags((prev) => prev.filter((t) => t !== tag))}
                >
                  <span>#{tag}</span>
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </Chip>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2.5">
          <h3 className="text-[15px] leading-[24px] font-medium text-text">ช่วงราคา (บาท)</h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={minInputId}
                className="text-[13px] leading-[18px] font-medium text-text"
              >
                ต่ำสุด
              </label>
              <input
                id={minInputId}
                type="number"
                min={0}
                max={1000000}
                inputMode="numeric"
                value={draftMin}
                onChange={(e) => {
                  setDraftMin(e.target.value);
                  if (draftPriceError) setDraftPriceError(null);
                }}
                placeholder="0"
                aria-invalid={Boolean(draftPriceError) || undefined}
                className={[
                  "h-12 w-full rounded-[12px] border bg-surface px-3.5 text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none",
                  draftPriceError
                    ? "border-danger focus:border-danger"
                    : "border-border focus:border-primary",
                ].join(" ")}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={maxInputId}
                className="text-[13px] leading-[18px] font-medium text-text"
              >
                สูงสุด
              </label>
              <input
                id={maxInputId}
                type="number"
                min={0}
                max={1000000}
                inputMode="numeric"
                value={draftMax}
                onChange={(e) => {
                  setDraftMax(e.target.value);
                  if (draftPriceError) setDraftPriceError(null);
                }}
                placeholder="ไม่จำกัด"
                aria-invalid={Boolean(draftPriceError) || undefined}
                className={[
                  "h-12 w-full rounded-[12px] border bg-surface px-3.5 text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none",
                  draftPriceError
                    ? "border-danger focus:border-danger"
                    : "border-border focus:border-primary",
                ].join(" ")}
              />
            </div>
          </div>
          {draftPriceError ? (
            <p role="alert" className="text-[13px] leading-[20px] text-danger">
              {draftPriceError}
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-2.5">
          <h3 className="text-[15px] leading-[24px] font-medium text-text">เรียงตาม</h3>
          <div className="flex flex-wrap gap-2">
            {sortOptions.map((option) => (
              <Chip
                key={option}
                selected={draftSort === option}
                onClick={() => setDraftSort(option)}
              >
                {SORT_LABELS[option]}
              </Chip>
            ))}
          </div>
        </div>
      </div>
    </Sheet>
  );
}

/**
 * Mobile header search strip:
 * - Home / Browse (1.1): Search input + horizontal scrolling categories (`shortNameTh`)
 * - Search (1.2): Back arrow + Search input with `×` + scrolling `ตัวกรอง (N)` & active chips
 */
export function MobileSearchAndCategories({
  categories,
  dormBuildings,
  filters,
  totalResults,
}: {
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
  totalResults?: number;
}) {
  const router = useRouter();
  const { isOffline, isSearchDegraded } = useSiteStatus();
  const filtersKey = [
    filters.q ?? "",
    filters.category ?? "",
    filters.dorm ?? "",
    filters.tags?.join(",") ?? "",
    filters.minPrice ?? "",
    filters.maxPrice ?? "",
    filters.sort ?? "",
    filters.page ?? "",
  ].join("|");
  const [query, setQuery] = useState(filters.q ?? "");
  const [prevFiltersKey, setPrevFiltersKey] = useState(filtersKey);
  const [filterOpen, setFilterOpen] = useState(false);

  if (prevFiltersKey !== filtersKey) {
    setPrevFiltersKey(filtersKey);
    setQuery(filters.q ?? "");
  }

  useEffect(() => {
    // Re-runs when Next.js <Activity> re-activates a cached route (e.g. clearing /search back to /),
    // dropping any typed text left in state before navigating away.
    let active = true;
    const targetQuery = filters.q ?? "";
    queueMicrotask(() => {
      if (active) setQuery(targetQuery);
    });
    return () => {
      active = false;
    };
  }, [filtersKey, filters.q]);

  const searchDisabled = isOffline || isSearchDegraded;
  const activeFilterCount = countActiveFilters(filters);
  const activeChips = getFilterChipEntries(categories, dormBuildings, filters);

  function searchFor(text: string) {
    router.push(
      buildFilterHref({
        ...filters,
        q: text.trim() || undefined,
        page: 1,
      }),
    );
  }

  const suggestions = useSearchSuggestions({
    query,
    onQueryChange: setQuery,
    onPickQuery: searchFor,
    disabled: searchDisabled,
  });

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (searchDisabled) return;
    const trimmed = query.trim();
    setQuery(trimmed);
    suggestions.close();
    searchFor(trimmed);
  }

  const searchInputBox = (
    <form onSubmit={onSubmit} role="search" className="relative min-w-0 flex-1">
      <div
        className={[
          "flex h-11 items-center gap-2 rounded-[12px] bg-surface-muted px-3.5",
          searchDisabled ? "opacity-[0.55]" : "",
        ].join(" ")}
      >
        <Search className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
        <input
          {...suggestions.inputProps}
          type="search"
          // While search is down the field shows its "unavailable" placeholder, not the old term.
          value={searchDisabled ? "" : query}
          disabled={searchDisabled}
          placeholder={
            searchDisabled ? "ค้นหาไม่ได้ชั่วคราว" : "ค้นหา เช่น พัดลม ตู้เย็น หนังสือแคล"
          }
          aria-label="ค้นหาประกาศ"
          className="h-full w-full bg-transparent text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none disabled:cursor-not-allowed"
        />
        {query && !searchDisabled ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              suggestions.close();
              if (filters.q) {
                router.push(buildFilterHref({ ...filters, q: undefined, page: 1 }));
              }
            }}
            aria-label="ล้างคำค้นหา"
            className="text-text-subtle hover:text-text cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary rounded-full"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
      <SearchSuggestionsList combo={suggestions} />
    </form>
  );

  if (filters.q) {
    return (
      <>
        <div className="border-b border-border bg-surface px-4 pb-[13px] pt-2 md:hidden">
          <div className="flex items-center gap-2">
            <Link
              href={buildFilterHref({ ...filters, q: undefined, sort: undefined, page: 1 })}
              aria-label="กลับ"
              className="-ml-1.5 inline-flex h-10 w-8 shrink-0 items-center justify-center rounded-full text-text hover:bg-surface-muted transition-colors"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </Link>
            {searchInputBox}
          </div>

          <div className="no-scrollbar -mx-4 mt-3 flex items-center gap-2 overflow-x-auto px-4">
            <FilterTriggerPill
              activeFilterCount={activeFilterCount}
              disabled={isOffline}
              onClick={() => !isOffline && setFilterOpen(true)}
            />
            {!isOffline
              ? activeChips.map((chip) => (
                  <Link
                    key={chip.key}
                    href={chip.removeHref}
                    className={chipClasses(true)}
                  >
                    <span className="sr-only">ลบตัวกรอง </span>
                    <span>{chip.label}</span>
                  </Link>
                ))
              : null}
          </div>

          <FilterSheet
            open={filterOpen}
            onClose={() => setFilterOpen(false)}
            categories={categories}
            dormBuildings={dormBuildings}
            filters={filters}
            totalResults={totalResults}
          />
        </div>
        {/* With a search term the site header is hidden on mobile, so this bar is the top bar. */}
        <MobileBannerSlot />
      </>
    );
  }

  return (
    <div className="border-b border-border bg-surface px-4 pb-[13px] pt-2.5 md:hidden">
      {searchInputBox}

      {/* Scrolling category row: uses shortNameTh; links still work during outages via cached / and /c/[slug] */}
      <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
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
 * Desktop 260px filter sidebar matching Figma 1.6 / 1.8 / 1.9 / 1.10:
 * - Highlighted option rows for both Categories (`ทั้งหมด` + live counts) and Dorms (`ทุกตึก` + list)
 * - Labeled Min/Max price inputs + `#C2255C` clear filter action
 */
export function DesktopFilterSidebar({
  categories,
  dormBuildings,
  filters,
  liveCategoryCounts,
  liveTotalCount,
}: {
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
  liveCategoryCounts?: Record<string, number>;
  liveTotalCount?: number;
}) {
  const router = useRouter();
  const { isOffline } = useSiteStatus();
  const minInputId = useId();
  const maxInputId = useId();
  const [minPrice, setMinPrice] = useState(
    filters.minPrice !== undefined ? String(filters.minPrice) : "",
  );
  const [maxPrice, setMaxPrice] = useState(
    filters.maxPrice !== undefined ? String(filters.maxPrice) : "",
  );
  const [priceError, setPriceError] = useState<string | null>(null);
  const [prevRange, setPrevRange] = useState({
    min: filters.minPrice,
    max: filters.maxPrice,
  });

  if (prevRange.min !== filters.minPrice || prevRange.max !== filters.maxPrice) {
    setPrevRange({ min: filters.minPrice, max: filters.maxPrice });
    setMinPrice(filters.minPrice !== undefined ? String(filters.minPrice) : "");
    setMaxPrice(filters.maxPrice !== undefined ? String(filters.maxPrice) : "");
    setPriceError(null);
  }

  const appliedMinText = filters.minPrice !== undefined ? String(filters.minPrice) : "";
  const appliedMaxText = filters.maxPrice !== undefined ? String(filters.maxPrice) : "";
  const priceDirty =
    minPrice.trim() !== appliedMinText || maxPrice.trim() !== appliedMaxText;

  function applyPrice(e: React.FormEvent) {
    e.preventDefault();
    if (isOffline) return;
    const result = parsePriceRangeInput(minPrice, maxPrice);
    if (!result.ok) {
      setPriceError(result.error);
      return;
    }
    setPriceError(null);
    router.push(
      buildFilterHref({
        ...filters,
        minPrice: result.minPrice,
        maxPrice: result.maxPrice,
        page: 1,
      }),
    );
  }

  const hasAnyFilter =
    Boolean(filters.category) ||
    Boolean(filters.dorm) ||
    Boolean(filters.tags && filters.tags.length > 0) ||
    filters.minPrice !== undefined ||
    filters.maxPrice !== undefined;

  return (
    <aside aria-label="ตัวกรองประกาศ" className="hidden w-[260px] shrink-0 md:flex md:flex-col md:gap-6">
      {/* Categories — always clickable via ISR routes even when offline */}
      <section className="flex flex-col gap-0.5">
        <h2 className="mb-1 text-[15px] leading-[24px] font-medium text-text">หมวดหมู่</h2>
        <ul className="flex flex-col gap-0.5">
          <li>
            <Link
              href={isOffline ? "/" : buildFilterHref({ ...filters, category: undefined, page: 1 })}
              className={[
                "flex min-h-[40px] items-center justify-between gap-3 rounded-[8px] px-3 py-2 text-[15px] leading-[24px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                !filters.category
                  ? "bg-primary-soft font-medium text-primary"
                  : "text-text hover:bg-surface-muted",
              ].join(" ")}
            >
              <span>ทั้งหมด</span>
              {liveTotalCount !== undefined ? (
                <span
                  className={[
                    "text-[15px] leading-[22px] font-normal tabular-nums",
                    !filters.category ? "text-primary" : "text-text-muted",
                  ].join(" ")}
                >
                  {liveTotalCount.toLocaleString("th-TH")}
                </span>
              ) : null}
            </Link>
          </li>
          {categories.map((cat) => {
            const active = filters.category === cat.slug;
            const catCount = liveCategoryCounts?.[String(cat.id)];
            return (
              <li key={cat.id}>
                <Link
                  href={
                    isOffline
                      ? `/c/${encodeURIComponent(cat.slug)}`
                      : buildFilterHref({ ...filters, category: cat.slug, page: 1 })
                  }
                  className={[
                    "flex min-h-[40px] items-center justify-between gap-3 rounded-[8px] px-3 py-2 text-[15px] leading-[24px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                    active
                      ? "bg-primary-soft font-medium text-primary"
                      : "text-text hover:bg-surface-muted",
                  ].join(" ")}
                >
                  <span className="truncate">{cat.nameTh}</span>
                  {catCount !== undefined ? (
                    <span
                      className={[
                        "shrink-0 text-[15px] leading-[22px] font-normal tabular-nums",
                        active ? "text-primary" : "text-text-muted",
                      ].join(" ")}
                    >
                      {catCount.toLocaleString("th-TH")}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      {/* Dorm buildings: option rows. Offline, the whole group (heading included) fades, since
          dorm filtering needs the live API. */}
      <section className={["flex flex-col gap-0.5", isOffline ? "opacity-40" : ""].join(" ")}>
        <h2 className="mb-1 text-[15px] leading-[24px] font-medium text-text">ตึก</h2>
        <ul role="list" aria-label="ตึก" className="flex flex-col gap-0.5">
          <li>
            {isOffline ? (
              <span
                aria-disabled="true"
                className={[
                  "flex min-h-[40px] items-center rounded-[8px] px-3 py-2 text-[15px] leading-[24px] cursor-not-allowed",
                  !filters.dorm ? "bg-primary-soft font-medium text-primary" : "text-text",
                ].join(" ")}
              >
                ทุกตึก
              </span>
            ) : (
              <Link
                href={buildFilterHref({ ...filters, dorm: undefined, page: 1 })}
                className={[
                  "flex min-h-[40px] items-center rounded-[8px] px-3 py-2 text-[15px] leading-[24px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                  !filters.dorm
                    ? "bg-primary-soft font-medium text-primary"
                    : "text-text hover:bg-surface-muted",
                ].join(" ")}
              >
                ทุกตึก
              </Link>
            )}
          </li>
          {dormBuildings.map((dorm) => {
            const active = filters.dorm === dorm.slug;
            return (
              <li key={dorm.id}>
                {isOffline ? (
                  <span
                    aria-disabled="true"
                    className={[
                      "flex min-h-[40px] items-center rounded-[8px] px-3 py-2 text-[15px] leading-[24px] cursor-not-allowed",
                      active ? "bg-primary-soft font-medium text-primary" : "text-text",
                    ].join(" ")}
                  >
                    {dorm.nameTh}
                  </span>
                ) : (
                  <Link
                    href={buildFilterHref({
                      ...filters,
                      dorm: dorm.slug,
                      page: 1,
                    })}
                    className={[
                      "flex min-h-[40px] items-center rounded-[8px] px-3 py-2 text-[15px] leading-[24px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                      active
                        ? "bg-primary-soft font-medium text-primary"
                        : "text-text hover:bg-surface-muted",
                    ].join(" ")}
                  >
                    {dorm.nameTh}
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {/* Price range: fades as a group while offline, like the dorm rows */}
      <section className={["flex flex-col gap-2.5", isOffline ? "opacity-40" : ""].join(" ")}>
        <h2 className="text-[15px] leading-[24px] font-medium text-text">ช่วงราคา (บาท)</h2>
        <form onSubmit={applyPrice} noValidate className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={minInputId}
                className="text-[15px] leading-[22px] font-medium text-text"
              >
                ต่ำสุด
              </label>
              <input
                id={minInputId}
                type="number"
                min={0}
                max={1000000}
                inputMode="numeric"
                value={minPrice}
                onChange={(e) => {
                  setMinPrice(e.target.value);
                  if (priceError) setPriceError(null);
                }}
                disabled={isOffline}
                placeholder="0"
                aria-invalid={Boolean(priceError) || undefined}
                className={[
                  "h-12 w-full rounded-[12px] border bg-surface px-3.5 text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none disabled:cursor-not-allowed",
                  priceError
                    ? "border-danger focus:border-danger"
                    : "border-border focus:border-primary",
                ].join(" ")}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor={maxInputId}
                className="text-[15px] leading-[22px] font-medium text-text"
              >
                สูงสุด
              </label>
              <input
                id={maxInputId}
                type="number"
                min={0}
                max={1000000}
                inputMode="numeric"
                value={maxPrice}
                onChange={(e) => {
                  setMaxPrice(e.target.value);
                  if (priceError) setPriceError(null);
                }}
                disabled={isOffline}
                placeholder="ไม่จำกัด"
                aria-invalid={Boolean(priceError) || undefined}
                className={[
                  "h-12 w-full rounded-[12px] border bg-surface px-3.5 text-[15px] leading-[24px] text-text placeholder:text-text-subtle focus:outline-none disabled:cursor-not-allowed",
                  priceError
                    ? "border-danger focus:border-danger"
                    : "border-border focus:border-primary",
                ].join(" ")}
              />
            </div>
          </div>
          {priceError ? (
            <p role="alert" className="text-[15px] leading-[22px] text-danger">
              {priceError}
            </p>
          ) : null}
          {priceDirty || (hasAnyFilter && !isOffline) ? (
            <div className="flex flex-wrap items-center gap-2">
              {priceDirty ? (
                <Button type="submit" variant="secondary" size="sm" disabled={isOffline}>
                  ใช้ช่วงราคา
                </Button>
              ) : null}
              {hasAnyFilter && !isOffline ? (
                <button
                  type="button"
                  onClick={() => {
                    setMinPrice("");
                    setMaxPrice("");
                    setPriceError(null);
                    router.push(buildFilterHref({ q: filters.q, sort: filters.sort }));
                  }}
                  className="inline-flex h-9 items-center rounded-[10px] px-3.5 text-[15px] leading-[22px] font-medium text-primary hover:bg-primary-soft transition-colors cursor-pointer"
                >
                  ล้างตัวกรอง
                </button>
              ) : null}
            </div>
          ) : null}
        </form>
      </section>
    </aside>
  );
}

/**
 * Toolbar controls: Mobile Filter Sheet trigger + Responsive Sort Menu (1.1, 1.2, 1.3 & 1.7).
 */
export function BrowseToolbarControls({
  categories,
  dormBuildings,
  filters,
  totalResults,
  showMobileFilterButton = true,
  showSort = true,
}: {
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
  totalResults?: number;
  showMobileFilterButton?: boolean;
  /** False with no results: there is nothing to sort. */
  showSort?: boolean;
}) {
  const router = useRouter();
  const { isOffline } = useSiteStatus();
  const sortListboxId = useId();
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [isMobile, setIsMobile] = useState(false);
  const [focusedSortIdx, setFocusedSortIdx] = useState(0);
  const sortRef = useRef<HTMLDivElement>(null);
  const sortTriggerRef = useRef<HTMLButtonElement>(null);
  const sortOptionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const { effectiveSort, sortOptions } = getEffectiveSort(filters);
  const activeFilterCount = countActiveFilters(filters);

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
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setSortOpen(false);
        sortTriggerRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [sortOpen, isMobile]);

  useEffect(() => {
    if (sortOpen && !isMobile) {
      sortOptionRefs.current[focusedSortIdx]?.focus();
    }
  }, [sortOpen, isMobile, focusedSortIdx]);

  function openSortMenu(initialIdx?: number) {
    if (isOffline) return;
    const currentIdx = Math.max(0, sortOptions.indexOf(effectiveSort));
    setFocusedSortIdx(initialIdx ?? currentIdx);
    setSortOpen(true);
  }

  function handleSortTriggerKeyDown(e: React.KeyboardEvent<HTMLButtonElement>) {
    if (isOffline || isMobile) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (!sortOpen) {
        openSortMenu();
      } else {
        setFocusedSortIdx((prev) => (prev + 1) % sortOptions.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (!sortOpen) {
        openSortMenu(sortOptions.length - 1);
      } else {
        setFocusedSortIdx((prev) => (prev - 1 + sortOptions.length) % sortOptions.length);
      }
    }
  }

  function handleSortListKeyDown(e: React.KeyboardEvent<HTMLUListElement>) {
    if (isMobile) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setFocusedSortIdx((prev) => (prev + 1) % sortOptions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setFocusedSortIdx((prev) => (prev - 1 + sortOptions.length) % sortOptions.length);
    } else if (e.key === "Home") {
      e.preventDefault();
      setFocusedSortIdx(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setFocusedSortIdx(sortOptions.length - 1);
    } else if (e.key === "Tab") {
      setSortOpen(false);
    }
  }

  function selectSort(nextSort: BrowseSort) {
    setSortOpen(false);
    router.push(buildFilterHref({ ...filters, sort: nextSort, page: 1 }));
  }

  const sortMenuList = (
    <ul
      id={sortListboxId}
      role="listbox"
      aria-label="เรียงลำดับ"
      onKeyDown={handleSortListKeyDown}
      className="flex flex-col"
    >
      {sortOptions.map((option, idx) => {
        const selected = option === effectiveSort;
        return (
          <li key={option} role="option" aria-selected={selected}>
            <button
              ref={(el) => {
                sortOptionRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => selectSort(option)}
              className={[
                "flex h-12 w-full items-center justify-between gap-3 px-4 text-left text-[15px] leading-[24px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                selected
                  ? "bg-primary-soft font-medium text-primary"
                  : "text-text hover:bg-surface-muted",
              ].join(" ")}
            >
              <span>{SORT_LABELS[option]}</span>
              {selected ? <Check className="h-5 w-5 text-primary" aria-hidden="true" /> : null}
            </button>
          </li>
        );
      })}
    </ul>
  );

  return (
    // Offline, sorting and filtering need the live API: on mobile the buttons are hidden, on
    // desktop the sort button stays in place, disabled.
    <div className={["shrink-0 items-center gap-2", isOffline ? "hidden md:flex" : "flex"].join(" ")}>
      {/* Sort dropdown button (1.1, 1.2, 1.6, 1.7) */}
      <div ref={sortRef} className={showSort ? "relative" : "hidden"}>
        <button
          ref={sortTriggerRef}
          type="button"
          disabled={isOffline}
          aria-haspopup="listbox"
          aria-expanded={sortOpen}
          aria-controls={!isMobile && sortOpen ? sortListboxId : undefined}
          onKeyDown={handleSortTriggerKeyDown}
          onClick={() => (sortOpen ? setSortOpen(false) : openSortMenu())}
          className={[
            "inline-flex h-[34px] items-center gap-1.5 rounded-full border bg-surface px-[13px] text-[13px] leading-[18px] font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:h-[38px] md:text-[15px] md:leading-[22px]",
            sortOpen && !isMobile
              ? "border-primary text-primary"
              : "border-border text-text hover:bg-surface-muted",
          ].join(" ")}
        >
          <ArrowUpDown className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{SORT_LABELS[effectiveSort]}</span>
        </button>

        {sortOpen && !isMobile ? (
          <div className="absolute right-0 top-[calc(100%+6px)] z-40 w-[220px] overflow-hidden rounded-[12px] border border-border bg-surface py-[7px] shadow-[0_8px_24px_rgba(0,0,0,0.14)]">
            {sortMenuList}
          </div>
        ) : null}
      </div>

      {/* Mobile filter sheet trigger (1.1) */}
      {showMobileFilterButton ? (
        <FilterTriggerPill
          activeFilterCount={activeFilterCount}
          disabled={isOffline}
          onClick={() => !isOffline && setFilterOpen(true)}
        />
      ) : null}

      {isMobile ? (
        <Sheet open={sortOpen} onClose={() => setSortOpen(false)} title="เรียงลำดับ">
          {sortMenuList}
        </Sheet>
      ) : null}

      {showMobileFilterButton ? (
        <FilterSheet
          open={filterOpen}
          onClose={() => setFilterOpen(false)}
          categories={categories}
          dormBuildings={dormBuildings}
          filters={filters}
          totalResults={totalResults}
        />
      ) : null}
    </div>
  );
}

/**
 * Active filter chips row.
 */
export function ActiveFilterChips({
  categories,
  dormBuildings,
  filters,
  tagsOnly = false,
  skipCategory = false,
  className = "",
}: {
  categories: readonly Lookup[];
  dormBuildings: readonly Lookup[];
  filters: ActiveFilters;
  tagsOnly?: boolean;
  /** Leave out the category chip where the category strip already shows it as selected. */
  skipCategory?: boolean;
  className?: string;
}) {
  const { isOffline } = useSiteStatus();
  if (isOffline) return null;

  const chips = getFilterChipEntries(categories, dormBuildings, filters, tagsOnly).filter(
    (chip) => !(skipCategory && chip.key === "category"),
  );
  if (chips.length === 0) return null;

  return (
      <div className={["flex flex-wrap items-center gap-2", className].filter(Boolean).join(" ")}>
      {chips.map((chip) => (
        <Link key={chip.key} href={chip.removeHref} className={chipClasses(true)}>
          <span className="sr-only">ลบตัวกรอง </span>
          <span>{chip.label}</span>
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      ))}
    </div>
  );
}

/**
 * Displays the cached snapshot timestamp beside the heading when `/api/status` reports offline (1.5, 1.10).
 * Defers reading `Date.now()` until after mount so SSR and initial client hydration stay identical.
 */
export function OfflineUpdatedLabel({ nowIso }: { nowIso?: string | null }) {
  const { isOffline } = useSiteStatus();
  const [nowMs, setNowMs] = useState<number | null>(null);

  useEffect(() => {
    if (!isOffline || !nowIso) {
      const clearTimer = window.setTimeout(() => setNowMs(null), 0);
      return () => window.clearTimeout(clearTimer);
    }
    const tick = () => setNowMs(Date.now());
    const initTimer = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 30_000);
    return () => {
      window.clearTimeout(initTimer);
      window.clearInterval(interval);
    };
  }, [isOffline, nowIso]);

  if (!isOffline || !nowIso || nowMs === null) return null;
  const label = formatUpdatedAgoThai(nowIso, new Date(nowMs));
  if (!label) return null;
  return (
    <span className="shrink-0 text-[12px] leading-[18px] font-normal text-text-muted md:text-[15px] md:leading-[22px]">
      {label}
    </span>
  );
}
