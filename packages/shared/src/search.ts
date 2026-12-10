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
