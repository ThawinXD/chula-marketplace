import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SUGGESTIONS_TTL_MS,
  getSearchSuggestionsSnapshot,
  invalidateSearchSuggestions,
  loadSearchSuggestions,
  resetSearchSuggestionsForTests,
} from "./search-suggestions-client";

describe("search-suggestions-client caching and invalidation", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T10:00:00.000Z"));
    resetSearchSuggestionsForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    resetSearchSuggestionsForTests();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  function suggestionsResponse(texts: string[]) {
    return new Response(
      JSON.stringify({
        suggestions: texts.map((text, idx) => ({ text, kind: "word", rank: idx + 1 })),
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  it("reuses suggestions within TTL, refetches after TTL expiry, and honors invalidation", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(suggestionsResponse(["พัดลม"]))
      .mockResolvedValueOnce(suggestionsResponse(["ตู้เย็น"]))
      .mockResolvedValueOnce(suggestionsResponse(["โต๊ะอ่านหนังสือ"]));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await loadSearchSuggestions();
    expect(getSearchSuggestionsSnapshot().map((s) => s.text)).toEqual(["พัดลม"]);

    await loadSearchSuggestions();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    invalidateSearchSuggestions();
    await loadSearchSuggestions();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(getSearchSuggestionsSnapshot().map((s) => s.text)).toEqual(["ตู้เย็น"]);

    vi.advanceTimersByTime(SUGGESTIONS_TTL_MS + 1);
    await loadSearchSuggestions();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(getSearchSuggestionsSnapshot().map((s) => s.text)).toEqual(["โต๊ะอ่านหนังสือ"]);
  });

  it("ignores an in-flight response that started before invalidateSearchSuggestions()", async () => {
    let resolveStale!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveStale = resolve;
          }),
      )
      .mockResolvedValueOnce(suggestionsResponse(["สดใหม่"]));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const firstLoad = loadSearchSuggestions();
    invalidateSearchSuggestions();

    resolveStale(suggestionsResponse(["ของเก่าค้าง"]));
    await firstLoad;

    expect(getSearchSuggestionsSnapshot()).toEqual([]);

    await loadSearchSuggestions();
    expect(getSearchSuggestionsSnapshot().map((s) => s.text)).toEqual(["สดใหม่"]);
  });
});
