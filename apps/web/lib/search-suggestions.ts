import {
  LIMITS,
  normalizeSuggestionText,
  type Lookup,
  type SearchSuggestion,
} from "@chula-marketplace/shared";

export type WebSuggestionKind = "word" | "tag" | "category" | "dorm";

/**
 * One row the search box can offer, as `/api/search-suggestions` returns it.
 * `text` is the matchable form (already normalized), `label` the text shown when it differs,
 * `href` where picking it goes (categories and dorms; words and tags run a search instead).
 */
export interface WebSuggestion {
  text: string;
  label?: string;
  kind: WebSuggestionKind;
  href?: string;
  rank: number;
}

export interface SearchSuggestionsPayload {
  suggestions: WebSuggestion[];
}

/**
 * Categories and dorm buildings are few and are direct shortcuts, so they sort above words and
 * tags that match the input equally well.
 */
export const LOOKUP_RANK = 1_000_000;

/** The catch-all "other" category and dorm say nothing as a suggestion. */
const SKIPPED_LOOKUP_SLUGS = new Set(["other"]);
const thaiGraphemeSegmenter = new Intl.Segmenter("th", { granularity: "grapheme" });

function isApiSuggestion(value: unknown): value is SearchSuggestion {
  if (!value || typeof value !== "object") return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.text === "string" &&
    (v.kind === "word" || v.kind === "tag") &&
    typeof v.sellers === "number" &&
    Number.isFinite(v.sellers)
  );
}

function lookupSuggestions(
  lookups: readonly Lookup[],
  kind: "category" | "dorm",
  hrefOf: (slug: string) => string,
): WebSuggestion[] {
  const out: WebSuggestion[] = [];
  for (const lookup of lookups) {
    if (SKIPPED_LOOKUP_SLUGS.has(lookup.slug)) continue;
    const label = lookup.nameTh.normalize("NFC");
    const href = hrefOf(lookup.slug);
    // Both the full and the short name are matchable; the row always shows the full name.
    const texts = new Set(
      [lookup.nameTh, lookup.shortNameTh].map(normalizeSuggestionText).filter(Boolean),
    );
    for (const text of texts) {
      out.push({ text, label, kind, href, rank: LOOKUP_RANK });
    }
  }
  return out;
}

/**
 * Merges the API's word/tag suggestions with the categories and dorm buildings from the cached
 * site metadata into the list the browser matches against.
 */
export function buildWebSuggestions(
  apiSuggestions: readonly unknown[],
  meta: { categories: readonly Lookup[]; dormBuildings: readonly Lookup[] },
): WebSuggestion[] {
  const words: WebSuggestion[] = [];
  for (const s of apiSuggestions) {
    if (!isApiSuggestion(s)) continue;
    const text = normalizeSuggestionText(s.text);
    if (!text) continue;
    words.push({ text, kind: s.kind, rank: s.sellers });
  }
  return [
    ...lookupSuggestions(meta.categories, "category", (slug) => `/c/${encodeURIComponent(slug)}`),
    ...lookupSuggestions(
      meta.dormBuildings,
      "dorm",
      (slug) => `/browse?dorm=${encodeURIComponent(slug)}`,
    ),
    ...words,
  ];
}

/** The text a row shows. */
export function suggestionLabel(s: WebSuggestion): string {
  return s.label ?? s.text;
}

function codePointLength(s: string): number {
  return [...s].length;
}

/** 0 = starts with the input, 1 = a later word starts with it, 2 = contains it, -1 = no match. */
function matchTier(text: string, input: string): number {
  if (text.startsWith(input)) return 0;
  const words = text.split(/\s+/);
  for (let i = 1; i < words.length; i++) {
    if (words[i]!.startsWith(input)) return 1;
  }
  return text.includes(input) ? 2 : -1;
}

/**
 * The suggestions to show for what the user has typed: prefix matches first, then matches where a
 * later word starts with the input, then any substring match. Within a tier the higher rank wins,
 * then the shorter text. Rows that would show the same text appear once (the best one), and at
 * most `limit` rows are returned. Input and candidates are compared NFC-normalized and lower-cased,
 * so Thai marks typed in a different order or Latin text with combining accents still match.
 */
export function matchSuggestions(
  suggestions: readonly WebSuggestion[],
  rawInput: string,
  limit: number = LIMITS.searchSuggestionsShown,
): WebSuggestion[] {
  const input = normalizeSuggestionText(rawInput);
  if (codePointLength(input) < 1 || limit <= 0) return [];

  const scored: Array<{ s: WebSuggestion; tier: number; len: number; idx: number }> = [];
  suggestions.forEach((s, idx) => {
    const text = normalizeSuggestionText(s.text);
    const tier = matchTier(text, input);
    if (tier < 0) return;
    scored.push({ s, tier, len: codePointLength(text), idx });
  });

  scored.sort(
    (a, b) => a.tier - b.tier || b.s.rank - a.s.rank || a.len - b.len || a.idx - b.idx,
  );

  const seen = new Set<string>();
  const out: WebSuggestion[] = [];
  for (const { s } of scored) {
    const key = normalizeSuggestionText(suggestionLabel(s));
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Splits a row's label around the first occurrence of the typed text, so the typed part can be
 * shown plain and the rest bold. Boundaries snap to whole Thai grapheme clusters so combining
 * tone marks and vowels never detach across inline spans. Returns null when the label does not
 * contain the typed text (for example a category matched by its short name).
 */
export function splitLabelOnMatch(
  label: string,
  rawInput: string,
): { before: string; match: string; after: string } | null {
  const input = normalizeSuggestionText(rawInput);
  if (!input) return null;
  const shown = label.normalize("NFC");
  const lower = shown.toLowerCase();
  // Lower-casing can change the length of a few characters; only split when it did not.
  if (lower.length !== shown.length) return null;
  const at = lower.indexOf(input);
  if (at < 0) return null;

  let start = at;
  let end = at + input.length;
  for (const part of thaiGraphemeSegmenter.segment(shown)) {
    const segStart = part.index;
    const segEnd = segStart + part.segment.length;
    if (segStart <= start && start < segEnd) {
      start = segStart;
    }
    if (segStart < end && end <= segEnd) {
      end = segEnd;
      break;
    }
  }

  return {
    before: shown.slice(0, start),
    match: shown.slice(start, end),
    after: shown.slice(end),
  };
}
