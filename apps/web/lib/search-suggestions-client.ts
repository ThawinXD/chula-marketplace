import type { SearchSuggestionsPayload, WebSuggestion } from "./search-suggestions";

/**
 * Browser-side store for the search-suggestion list. The list is fetched from the BFF route once,
 * on the first focus of any search box, and kept in memory for the rest of the page session
 * (client-side navigations keep it), shared by every search box. Typing never fetches.
 * A failed fetch leaves the list empty and lets the next focus try again.
 */

const EMPTY: readonly WebSuggestion[] = Object.freeze([]);
export const SUGGESTIONS_TTL_MS = 5 * 60 * 1000;

let suggestions: readonly WebSuggestion[] = EMPTY;
let loaded = false;
let fetchedAt = 0;
let storeEpoch = 0;
let inFlight: Promise<void> | null = null;
const listeners = new Set<() => void>();

function isWebSuggestion(value: unknown): value is WebSuggestion {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.text === "string" &&
    typeof v.kind === "string" &&
    ["word", "tag", "category", "dorm"].includes(v.kind) &&
    typeof v.rank === "number" &&
    (v.label === undefined || typeof v.label === "string") &&
    (v.href === undefined || (typeof v.href === "string" && v.href.startsWith("/")))
  );
}

export function loadSearchSuggestions(): Promise<void> {
  if (loaded && Date.now() - fetchedAt < SUGGESTIONS_TTL_MS) {
    return Promise.resolve();
  }
  if (inFlight) return inFlight;
  const requestEpoch = storeEpoch;
  const promise = fetch("/api/search-suggestions", { headers: { Accept: "application/json" } })
    .then((res) => {
      if (!res.ok) throw new Error(`search suggestions: ${res.status}`);
      return res.json() as Promise<Partial<SearchSuggestionsPayload>>;
    })
    .then((body) => {
      if (storeEpoch !== requestEpoch) return;
      const list = Array.isArray(body?.suggestions)
        ? body.suggestions.filter(isWebSuggestion)
        : [];
      suggestions = list;
      loaded = true;
      fetchedAt = Date.now();
      for (const listener of listeners) listener();
    })
    .catch(() => {
      // Suggestions are optional; the box keeps working without them.
    })
    .finally(() => {
      if (inFlight === promise) {
        inFlight = null;
      }
    });
  inFlight = promise;
  return promise;
}

/** Marks cached search suggestions stale so the next search focus fetches fresh results. */
export function invalidateSearchSuggestions(): void {
  storeEpoch += 1;
  loaded = false;
  fetchedAt = 0;
  inFlight = null;
}

export function subscribeSearchSuggestions(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSearchSuggestionsSnapshot(): readonly WebSuggestion[] {
  return suggestions;
}

export function getServerSearchSuggestionsSnapshot(): readonly WebSuggestion[] {
  return EMPTY;
}

/** Test helper: forget the loaded list. */
export function resetSearchSuggestionsForTests(): void {
  storeEpoch += 1;
  suggestions = EMPTY;
  loaded = false;
  fetchedAt = 0;
  inFlight = null;
}
