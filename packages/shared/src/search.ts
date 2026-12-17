import { LIMITS } from './limits.ts';

// Filler words skipped when picking a shorter fallback search word for empty search results.
export const FILLER_WORDS: ReadonlySet<string> = new Set([
  'หา',
  'ขาย',
  'ซื้อ',
  'อยาก',
  'อยากได้',
  'ได้',
  'รับ',
  'ปล่อย',
  'ส่งต่อ',
  'ด่วน',
  'ราคา',
  'ถูก',
  'มือสอง',
  'มือ',
  'สอง',
  'ของ',
  'ใหม่',
  'สภาพ',
  'ดี',
  'มาก',
  'buy',
  'sell',
  'sale',
  'wtb',
  'wts',
]);

const segmenter = new Intl.Segmenter('th', { granularity: 'word' });

/**
 * Picks the first meaningful word from a Thai/English query to suggest a broader search
 * when the original query returns no results.
 */
export function suggestionWord(q: string): string | null {
  for (const s of segmenter.segment(q.normalize('NFC'))) {
    const w = s.segment.toLowerCase();
    if (s.isWordLike && !FILLER_WORDS.has(w) && [...w].length >= 2 && !/^\d+$/.test(w)) {
      return s.segment;
    }
  }
  return null;
}

// Words that say nothing about what is for sale: sale talk, condition, units and connectors.
// Never offered as search suggestions.
export const SUGGESTION_STOP_WORDS: ReadonlySet<string> = new Set([
  ...FILLER_WORDS,
  'ใช้', 'งาน', 'ใช้งาน', 'ปกติ', 'สวย', 'เหมือน', 'แทบ', 'ไม่', 'มี', 'ไม่มี', 'รอย',
  'เดียว', 'ครั้ง', 'ปี', 'เดือน', 'วัน', 'แล้ว', 'พร้อม', 'ส่ง', 'นัด', 'รับ',
  'และ', 'กับ', 'หรือ', 'ที่', 'ให้', 'จาก', 'ใน', 'แบบ', 'อัน', 'ตัว', 'ชิ้น', 'ชุด', 'คู่',
  'นิ้ว', 'ลิตร', 'คิว', 'ซม', 'มม', 'กก', 'กรัม', 'ขนาด', 'สี', 'ไซซ์', 'ไซส์',
  'the', 'and', 'for', 'with', 'new', 'used', 'like', 'size', 'cm', 'mm', 'kg', 'inch',
]);

/** NFC, trimmed, Latin lower-cased: the form suggestions are counted and matched in. */
export function normalizeSuggestionText(s: string): string {
  return s.normalize('NFC').trim().toLowerCase();
}

function isUsableSegment(w: string): boolean {
  return !/\d/.test(w) && !SUGGESTION_STOP_WORDS.has(w);
}

/** Letters not counting Thai vowel and tone marks: "ตู้" is 1, "พัดลม" is 4. */
function baseLetterCount(w: string): number {
  return [...w.replace(/\p{M}/gu, '')].length;
}

/**
 * The distinct candidate search suggestions in a listing title.
 *
 * The title is split on spaces, and a chunk that looks like a handle, link or ID is dropped
 * whole: one with "@", "/", ":" or a dot inside, or one mixing Latin letters and digits. Each
 * remaining chunk is split with Intl.Segmenter (Thai has no spaces) into runs of touching words
 * ("rice-cooker" is two runs). A run loses stop words and numbers at both ends, then gives two
 * candidates: the whole run ("ตู้เย็นมินิ", "พัดลมตั้งโต๊ะ") and its first word ("พัดลม") when that
 * has at least 2 letters. Inner pieces are never candidates, because the segmenter over-splits
 * Thai ("มินิ" into "มิ" + "นิ"). Candidates must fit the length limits.
 */
export function extractSuggestionWords(title: string): string[] {
  const { min, max } = LIMITS.searchSuggestionWordChars;
  const out = new Set<string>();
  const add = (text: string) => {
    const len = [...text].length;
    if (len >= min && len <= max) out.add(text);
  };
  for (const chunk of title.normalize('NFC').split(/\s+/)) {
    if (!chunk) continue;
    if (/[@/:]|\.\S/.test(chunk)) continue;
    if (/[a-z]/i.test(chunk) && /\d/.test(chunk)) continue;
    const runs: string[][] = [[]];
    for (const s of segmenter.segment(chunk)) {
      if (s.isWordLike) runs[runs.length - 1]!.push(normalizeSuggestionText(s.segment));
      else if (runs[runs.length - 1]!.length > 0) runs.push([]);
    }
    for (const run of runs) {
      let start = 0;
      let end = run.length;
      while (start < end && !isUsableSegment(run[start]!)) start++;
      while (end > start && !isUsableSegment(run[end - 1]!)) end--;
      if (start === end) continue;
      add(run.slice(start, end).join(''));
      const head = run[start]!;
      if (baseLetterCount(head) >= 2) add(head);
    }
  }
  return [...out];
}

function segmentCount(text: string): number {
  let n = 0;
  for (const s of segmenter.segment(text)) if (s.isWordLike) n++;
  return n;
}

/**
 * Turns "candidate -> number of different sellers using it" into the suggestion list.
 *
 * Keeps candidates used by at least `LIMITS.searchSuggestionMinSellers` sellers. Then, where a
 * longer kept candidate contains a shorter one and both have the same seller count (so the shorter
 * never appears without the longer), the shorter is dropped if it sits inside the longer (like
 * "เย็น" in "ตู้เย็น") or is itself a multi-word piece (like "หม้อหุง" in "หม้อหุงข้าว"); a single
 * word at the start ("หม้อ") stays, because people type it. Returns at most
 * `LIMITS.searchSuggestionsMax`, most sellers first, then shortest.
 */
export function pickSuggestions(
  sellersByText: ReadonlyMap<string, number>,
): Array<{ text: string; sellers: number }> {
  const kept = [...sellersByText]
    .filter(([, n]) => n >= LIMITS.searchSuggestionMinSellers)
    .map(([text, sellers]) => ({ text, sellers, words: segmentCount(text) }));
  const result = kept.filter(
    (c) =>
      !kept.some(
        (o) =>
          o.text !== c.text &&
          o.sellers === c.sellers &&
          o.text.includes(c.text) &&
          (!o.text.startsWith(c.text) || c.words > 1),
      ),
  );
  result.sort(
    (x, y) =>
      y.sellers - x.sellers ||
      [...x.text].length - [...y.text].length ||
      x.text.localeCompare(y.text, 'th'),
  );
  return result.slice(0, LIMITS.searchSuggestionsMax).map(({ text, sellers }) => ({ text, sellers }));
}
