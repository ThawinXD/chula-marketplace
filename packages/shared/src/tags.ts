import { LIMITS } from './limits.ts';
import { cleanSingleLine, codePointLength } from './text.ts';

/**
 * Normalizes one tag: NFC, trimmed, internal whitespace collapsed, Latin letters lowercased,
 * leading `#` removed, 1..30 code points. Returns null if empty or over the length limit.
 */
export function normalizeTag(raw: string): string | null {
  let cleaned = cleanSingleLine(raw);
  if (cleaned.startsWith('#')) {
    cleaned = cleanSingleLine(cleaned.slice(1));
  }
  cleaned = cleaned.replace(/[A-Z]+/g, (m) => m.toLowerCase());
  const len = codePointLength(cleaned);
  if (len < 1 || len > LIMITS.tagMaxChars) return null;
  return cleaned;
}

export type TagsNormalizationResult =
  | { ok: true; value: string[] }
  | { ok: false; reason: 'INVALID_TAG' | 'TOO_MANY_TAGS' };

/** Normalizes, deduplicates, and enforces the per-listing tag limit. */
export function normalizeTags(rawTags: readonly string[]): TagsNormalizationResult {
  const seen = new Set<string>();
  const out: string[] = [];

  for (const raw of rawTags) {
    const tag = normalizeTag(raw);
    if (tag === null) return { ok: false, reason: 'INVALID_TAG' };
    if (!seen.has(tag)) {
      seen.add(tag);
      out.push(tag);
    }
  }

  if (out.length > LIMITS.tagsPerListing) {
    return { ok: false, reason: 'TOO_MANY_TAGS' };
  }

  return { ok: true, value: out };
}
