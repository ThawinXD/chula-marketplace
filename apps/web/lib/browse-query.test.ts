import { describe, expect, it } from "vitest";
import {
  buildFilterHref,
  formatPriceRangeLabel,
  parseBrowseSearchParams,
  parseFiltersFromLocation,
  parsePriceRangeInput,
} from "./browse-query";

describe("parsePriceRangeInput", () => {
  it("accepts empty and valid integer bounds", () => {
    expect(parsePriceRangeInput("", "")).toEqual({
      ok: true,
      minPrice: undefined,
      maxPrice: undefined,
    });
    expect(parsePriceRangeInput("0", "500")).toEqual({
      ok: true,
      minPrice: 0,
      maxPrice: 500,
    });
    expect(parsePriceRangeInput("300", "300")).toEqual({
      ok: true,
      minPrice: 300,
      maxPrice: 300,
    });
  });

  it("rejects inverted, negative, decimal, or over-limit values", () => {
    expect(parsePriceRangeInput("500", "200")).toEqual({
      ok: false,
      error: "ราคาต่ำสุดต้องไม่เกินราคาสูงสุด",
    });
    expect(parsePriceRangeInput("-5", "100").ok).toBe(false);
    expect(parsePriceRangeInput("10.5", "100").ok).toBe(false);
    expect(parsePriceRangeInput("0", "2000000").ok).toBe(false);
  });
});

describe("parseBrowseSearchParams", () => {
  it("preserves valid filters when price range is inverted or page is invalid", () => {
    const parsed = parseBrowseSearchParams({
      q: "พัดลม",
      category: "appliances",
      dorm: "champa",
      tags: "พัดลม, #ย้ายหอ, พัดลม",
      minPrice: "500",
      maxPrice: "200",
      sort: "price_asc",
      page: "9999",
    });

    expect(parsed.q).toBe("พัดลม");
    expect(parsed.category).toBe("appliances");
    expect(parsed.dorm).toBe("champa");
    expect(parsed.tags).toEqual(["พัดลม", "ย้ายหอ"]);
    expect(parsed.minPrice).toBeUndefined();
    expect(parsed.maxPrice).toBeUndefined();
    expect(parsed.sort).toBe("price_asc");
    expect(parsed.page).toBe(1);
  });

  it("drops stale sort=relevance when query is absent", () => {
    const withoutQ = parseBrowseSearchParams({
      category: "books",
      sort: "relevance",
    });
    expect(withoutQ.category).toBe("books");
    expect(withoutQ.sort).toBeUndefined();

    const withQ = parseBrowseSearchParams({
      q: "แคลคูลัส",
      sort: "relevance",
    });
    expect(withQ.q).toBe("แคลคูลัส");
    expect(withQ.sort).toBe("relevance");
  });
});

describe("buildFilterHref", () => {
  it("routes category-only state to /c/[slug] and empty state to /", () => {
    expect(buildFilterHref({})).toBe("/");
    expect(buildFilterHref({ category: "books" })).toBe("/c/books");
    expect(buildFilterHref({ category: "books", sort: "newest" })).toBe("/c/books");
    expect(buildFilterHref({ category: "books", sort: "relevance" })).toBe("/c/books");
  });

  it("drops sort=relevance when q is cleared and keeps other filters including tags", () => {
    expect(
      buildFilterHref({
        q: undefined,
        category: "appliances",
        dorm: "champa",
        tags: ["พัดลม", "ย้ายหอ"],
        maxPrice: 500,
        sort: "relevance",
      }),
    ).toBe(
      "/browse?category=appliances&dorm=champa&tags=%E0%B8%9E%E0%B8%B1%E0%B8%94%E0%B8%A5%E0%B8%A1%2C%E0%B8%A2%E0%B9%89%E0%B8%B2%E0%B8%A2%E0%B8%AB%E0%B8%AD&maxPrice=500",
    );
  });

  it("keeps explicit non-default sort with search query and omits default relevance", () => {
    expect(buildFilterHref({ q: "พัดลม", sort: "relevance" })).toBe(
      "/search?q=%E0%B8%9E%E0%B8%B1%E0%B8%94%E0%B8%A5%E0%B8%A1",
    );
    expect(buildFilterHref({ q: "พัดลม", sort: "newest" })).toBe(
      "/search?q=%E0%B8%9E%E0%B8%B1%E0%B8%94%E0%B8%A5%E0%B8%A1&sort=newest",
    );
  });
});

describe("parseFiltersFromLocation", () => {
  it("preserves category from /c/[slug] and secondary filters from /browse and /search", () => {
    expect(parseFiltersFromLocation("/c/books", "")).toEqual({
      q: undefined,
      category: "books",
      dorm: undefined,
      tags: undefined,
      minPrice: undefined,
      maxPrice: undefined,
      sort: undefined,
    });

    expect(
      parseFiltersFromLocation("/browse", "?category=appliances&dorm=champa&tags=fan&maxPrice=500&sort=price_asc"),
    ).toEqual({
      q: undefined,
      category: "appliances",
      dorm: "champa",
      tags: ["fan"],
      minPrice: undefined,
      maxPrice: 500,
      sort: "price_asc",
    });

    expect(parseFiltersFromLocation("/me/listings", "?tab=live")).toEqual({});
  });
});

describe("formatPriceRangeLabel", () => {
  it("formats both bounds, min-only, max-only, and empty", () => {
    expect(formatPriceRangeLabel(100, 1500)).toBe("฿100–฿1,500");
    expect(formatPriceRangeLabel(100, undefined)).toBe("ตั้งแต่ ฿100");
    expect(formatPriceRangeLabel(undefined, 500)).toBe("ไม่เกิน ฿500");
    expect(formatPriceRangeLabel(undefined, undefined)).toBeNull();
  });
});
