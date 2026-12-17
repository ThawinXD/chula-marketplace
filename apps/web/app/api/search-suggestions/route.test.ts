import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Lookup, MetaResponse } from "@chula-marketplace/shared";

const api = vi.hoisted(() => ({
  fetchMeta: vi.fn(),
  fetchSearchSuggestions: vi.fn(),
}));

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
// `connection()` needs a real request scope; outside Next it only has to resolve.
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  connection: vi.fn(async () => undefined),
}));
vi.mock("@/lib/api-client", () => ({
  ...api,
  fetchBrowseItems: vi.fn(),
  fetchPublicItem: vi.fn(),
  isApiError: () => false,
}));

const { GET } = await import("./route");

const lookup = (slug: string, nameTh: string, shortNameTh: string): Lookup => ({
  id: 1,
  slug,
  nameTh,
  shortNameTh,
  nameEn: slug,
});

const META = {
  categories: [lookup("books", "หนังสือและอุปกรณ์การเรียน", "หนังสือ")],
  dormBuildings: [lookup("champa", "ตึกจำปา", "จำปา")],
  predefinedTags: [],
} as unknown as MetaResponse;

describe("GET /api/search-suggestions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("merges word/tag suggestions with categories and dorms and caches for an hour", async () => {
    api.fetchMeta.mockResolvedValue(META);
    api.fetchSearchSuggestions.mockResolvedValue({
      suggestions: [
        { text: "พัดลม", kind: "word", sellers: 6 },
        { text: "ikea", kind: "tag", sellers: 2 },
      ],
    });

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(
      "public, s-maxage=3600, stale-while-revalidate=86400",
    );
    const body = await res.json();
    expect(body.suggestions).toEqual([
      expect.objectContaining({ text: "หนังสือและอุปกรณ์การเรียน", kind: "category", href: "/c/books" }),
      expect.objectContaining({ text: "หนังสือ", label: "หนังสือและอุปกรณ์การเรียน", kind: "category", href: "/c/books" }),
      expect.objectContaining({ text: "ตึกจำปา", kind: "dorm", href: "/browse?dorm=champa" }),
      expect.objectContaining({ text: "จำปา", label: "ตึกจำปา", kind: "dorm", href: "/browse?dorm=champa" }),
      { text: "พัดลม", kind: "word", rank: 6 },
      { text: "ikea", kind: "tag", rank: 2 },
    ]);
  });

  it("still returns categories and dorms with a short cache when the word list fails", async () => {
    api.fetchMeta.mockResolvedValue(META);
    api.fetchSearchSuggestions.mockRejectedValue(new Error("offline"));

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=60, stale-while-revalidate=60");
    const body = await res.json();
    expect(body.suggestions.map((s: { kind: string }) => s.kind)).toEqual([
      "category",
      "category",
      "dorm",
      "dorm",
    ]);
  });

  it("returns an empty list with a short cache when the API is down entirely", async () => {
    api.fetchMeta.mockRejectedValue(new Error("offline"));
    api.fetchSearchSuggestions.mockRejectedValue(new Error("offline"));

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, s-maxage=60, stale-while-revalidate=60");
    expect(await res.json()).toEqual({ suggestions: [] });
  });
});
