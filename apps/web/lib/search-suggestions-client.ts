import type { SearchSuggestionsPayload, WebSuggestion } from "./search-suggestions";

/**
 * Browser-side store for the search-suggestion list. The list is fetched from the BFF route once,
 * on the first focus of any search box, and kept in memory for the rest of the page session
 * (client-side navigations keep it), shared by every search box. Typing never fetches.
 * A failed fetch leaves the list empty and lets the next focus try again.
 */

const EMPTY: readonly WebSuggestion[] = Object.freeze([]);

let suggestions: readonly WebSuggestion[] = EMPTY;
let loaded = false;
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
  if (loaded) return Promise.resolve();
  if (inFlight) return inFlight;
  inFlight = fetch("/api/search-suggestions", { headers: { Accept: "application/json" } })
    .then((res) => {
      if (!res.ok) throw new Error(`search suggestions: ${res.status}`);
      return res.json() as Promise<Partial<SearchSuggestionsPayload>>;
    })
    .then((body) => {
      const list = Array.isArray(body?.suggestions)
        ? body.suggestions.filter(isWebSuggestion)
        : [];
      suggestions = list;
      loaded = true;
      for (const listener of listeners) listener();
    })
    .catch(() => {
      // Suggestions are optional; the box keeps working without them.
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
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
  suggestions = EMPTY;
  loaded = false;
  inFlight = null;
}
