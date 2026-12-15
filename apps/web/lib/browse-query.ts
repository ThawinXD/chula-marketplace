import {
  BROWSE_SORTS,
  BrowseQuerySchema,
  LIMITS,
  cleanSingleLine,
  codePointLength,
  normalizeTag,
  type BrowseQuery,
  type BrowseSort,
} from "@chula-marketplace/shared";

export interface ActiveFilters {
  q?: string;
  category?: string;
  dorm?: string;
  tags?: string[];
  minPrice?: number;
  maxPrice?: number;
  sort?: BrowseSort;
  page?: number;
}

export type PriceRangeParseResult =
  | { ok: true; minPrice: number | undefined; maxPrice: number | undefined }
  | { ok: false; error: string };

const NON_NEGATIVE_INT_RE = /^\d+$/;
const SORT_SET = new Set<string>(BROWSE_SORTS);

function firstParam(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

function parseStrictBoundedInt(
  raw: string | undefined,
  min: number,
  max: number,
): number | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!NON_NEGATIVE_INT_RE.test(trimmed)) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isSafeInteger(parsed) || parsed < min || parsed > max) return undefined;
  return parsed;
}

export function normalizeFilterTags(raw: string | string[] | readonly string[] | undefined): string[] {
  if (!raw) return [];
  const entries: readonly string[] = typeof raw === "string" ? [raw] : raw;
  const seen = new Set<string>();
  const out: string[] = [];

  for (const entry of entries) {
    for (const part of entry.split(",")) {
      const normalized = normalizeTag(part);
      if (normalized && !seen.has(normalized)) {
        seen.add(normalized);
        out.push(normalized);
        if (out.length >= LIMITS.tagsPerListing) {
          return out;
        }
      }
    }
  }
  return out;
}

/**
 * Validates user-typed min/max price inputs before applying filters.
 */
export function parsePriceRangeInput(minRaw: string, maxRaw: string): PriceRangeParseResult {
  const minTrimmed = minRaw.trim();
  const maxTrimmed = maxRaw.trim();

  let minPrice: number | undefined;
  let maxPrice: number | undefined;

  if (minTrimmed !== "") {
    minPrice = parseStrictBoundedInt(minTrimmed, LIMITS.priceThb.min, LIMITS.priceThb.max);
    if (minPrice === undefined) {
      return {
        ok: false,
        error: `ราคาต้องเป็นจำนวนเต็มตั้งแต่ ${LIMITS.priceThb.min.toLocaleString("th-TH")} ถึง ${LIMITS.priceThb.max.toLocaleString("th-TH")} บาท`,
      };
    }
  }

  if (maxTrimmed !== "") {
    maxPrice = parseStrictBoundedInt(maxTrimmed, LIMITS.priceThb.min, LIMITS.priceThb.max);
    if (maxPrice === undefined) {
      return {
        ok: false,
        error: `ราคาต้องเป็นจำนวนเต็มตั้งแต่ ${LIMITS.priceThb.min.toLocaleString("th-TH")} ถึง ${LIMITS.priceThb.max.toLocaleString("th-TH")} บาท`,
      };
    }
  }

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    return { ok: false, error: "ราคาต่ำสุดต้องไม่เกินราคาสูงสุด" };
  }

  return { ok: true, minPrice, maxPrice };
}

export function formatPriceRangeLabel(
  minPrice?: number,
  maxPrice?: number,
): string | null {
  if (minPrice !== undefined && maxPrice !== undefined) {
    return `฿${minPrice.toLocaleString("th-TH")}–฿${maxPrice.toLocaleString("th-TH")}`;
  }
  if (minPrice !== undefined) {
    return `ตั้งแต่ ฿${minPrice.toLocaleString("th-TH")}`;
  }
  if (maxPrice !== undefined) {
    return `ไม่เกิน ฿${maxPrice.toLocaleString("th-TH")}`;
  }
  return null;
}

/**
 * Builds a canonical marketplace URL for the given filter state:
 * - `/` or `/c/[slug]` when no query or secondary filters are active
 * - `/search` when `q` is set, `/browse` otherwise
 * Automatically drops `sort=relevance` when `q` is empty and omits the default sort.
 */
export function buildFilterHref(next: ActiveFilters): string {
  const qRaw = next.q ? cleanSingleLine(next.q) : "";
  const q = qRaw !== "" ? qRaw : undefined;
  const tags = normalizeFilterTags(next.tags);

  const defaultSort: BrowseSort = q ? "relevance" : "newest";
  const normalizedSort: BrowseSort | undefined =
    next.sort && SORT_SET.has(next.sort) && !(next.sort === "relevance" && !q)
      ? next.sort
      : undefined;
  const explicitSort =
    normalizedSort && normalizedSort !== defaultSort ? normalizedSort : undefined;

  const hasValidPriceRange =
    !(
      next.minPrice !== undefined &&
      next.maxPrice !== undefined &&
      next.minPrice > next.maxPrice
    );
  const minPrice = hasValidPriceRange ? next.minPrice : undefined;
  const maxPrice = hasValidPriceRange ? next.maxPrice : undefined;

  const hasSecondaryFilters =
    Boolean(next.dorm) ||
    tags.length > 0 ||
    minPrice !== undefined ||
    maxPrice !== undefined ||
    Boolean(explicitSort) ||
    Boolean(next.page && next.page > 1);

  if (!q && !hasSecondaryFilters) {
    return next.category ? `/c/${encodeURIComponent(next.category)}` : "/";
  }

  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (next.category) params.set("category", next.category);
  if (next.dorm) params.set("dorm", next.dorm);
  if (tags.length > 0) params.set("tags", tags.join(","));
  if (minPrice !== undefined) params.set("minPrice", String(minPrice));
  if (maxPrice !== undefined) params.set("maxPrice", String(maxPrice));
  if (explicitSort) params.set("sort", explicitSort);
  if (next.page && next.page > 1) params.set("page", String(next.page));

  const base = q ? "/search" : "/browse";
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

/**
 * Parses URL searchParams per field so a single malformed parameter (e.g. `minPrice > maxPrice`
 * or an out-of-range `page`) never wipes out the rest of the user's valid filters.
 */
export function parseBrowseSearchParams(
  raw: Record<string, string | string[] | undefined>,
  options: { includeQuery?: boolean; fallbackCategory?: string } = {},
): BrowseQuery {
  const includeQuery = options.includeQuery ?? true;

  let q: string | undefined;
  if (includeQuery) {
    const rawQ = firstParam(raw.q);
    if (rawQ !== undefined) {
      const cleaned = cleanSingleLine(rawQ);
      if (cleaned !== "" && codePointLength(cleaned) <= LIMITS.browseQueryMaxChars) {
        q = cleaned;
      }
    }
  }

  const rawCategory = firstParam(raw.category)?.trim();
  const category =
    rawCategory && rawCategory.length <= 64
      ? rawCategory
      : options.fallbackCategory && options.fallbackCategory.length <= 64
        ? options.fallbackCategory
        : undefined;

  const rawDorm = firstParam(raw.dorm)?.trim();
  const dorm = rawDorm && rawDorm.length <= 64 ? rawDorm : undefined;

  const tags = normalizeFilterTags(raw.tags);

  let minPrice = parseStrictBoundedInt(
    firstParam(raw.minPrice),
    LIMITS.priceThb.min,
    LIMITS.priceThb.max,
  );
  let maxPrice = parseStrictBoundedInt(
    firstParam(raw.maxPrice),
    LIMITS.priceThb.min,
    LIMITS.priceThb.max,
  );
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    minPrice = undefined;
    maxPrice = undefined;
  }

  const rawSort = firstParam(raw.sort)?.trim();
  const sort: BrowseSort | undefined =
    rawSort && SORT_SET.has(rawSort) && !(rawSort === "relevance" && !q)
      ? (rawSort as BrowseSort)
      : undefined;

  const page = parseStrictBoundedInt(firstParam(raw.page), 1, LIMITS.browseMaxPage) ?? 1;

  const candidate = {
    ...(q ? { q } : {}),
    ...(category ? { category } : {}),
    ...(dorm ? { dorm } : {}),
    ...(tags.length > 0 ? { tags } : {}),
    ...(minPrice !== undefined ? { minPrice } : {}),
    ...(maxPrice !== undefined ? { maxPrice } : {}),
    ...(sort ? { sort } : {}),
    page,
  };

  const parsed = BrowseQuerySchema.safeParse(candidate);
  if (parsed.success) {
    return parsed.data;
  }

  return {
    q: undefined,
    page: 1,
    limit: LIMITS.browseDefaultLimit,
    purpose: "SEARCH",
  };
}

/**
 * Extracts active browse/search filters from the current browser location so submitting
 * or clearing a query in the desktop header preserves active filters on discovery routes.
 */
export function parseFiltersFromLocation(pathname: string, search: string): ActiveFilters {
  const categoryMatch = /^\/c\/([^/]+)\/?$/.exec(pathname);
  const isDiscoveryRoute =
    pathname === "/" ||
    pathname === "/browse" ||
    pathname === "/search" ||
    Boolean(categoryMatch);

  if (!isDiscoveryRoute) {
    return {};
  }

  const params = new URLSearchParams(search);
  const raw: Record<string, string | string[]> = {};
  for (const [key, value] of params.entries()) {
    const existing = raw[key];
    if (existing === undefined) {
      raw[key] = value;
    } else if (Array.isArray(existing)) {
      existing.push(value);
    } else {
      raw[key] = [existing, value];
    }
  }

  let fallbackCategory: string | undefined;
  if (categoryMatch) {
    try {
      fallbackCategory = decodeURIComponent(categoryMatch[1]!);
    } catch {
      fallbackCategory = categoryMatch[1];
    }
  }

  const parsed = parseBrowseSearchParams(raw, {
    includeQuery: true,
    fallbackCategory,
  });

  return {
    q: parsed.q,
    category: parsed.category,
    dorm: parsed.dorm,
    tags: parsed.tags,
    minPrice: parsed.minPrice,
    maxPrice: parsed.maxPrice,
    sort: parsed.sort,
  };
}
