import { describe, expect, it } from 'vitest';
import {
  announcementPhaseOf,
  extractSuggestionWords,
  phaseOf,
  LIMITS,
  pickSuggestions,
  suggestionWord,
} from '../src/index.ts';

describe('phaseOf', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const hour = 3_600_000;

  it('derives LIVE, GRACE, DUE_FOR_PURGE, UNDER_REVIEW, and ENDED', () => {
    expect(phaseOf({ status: 'ACTIVE', expiresAt: new Date(now.getTime() + 1000) }, now)).toBe('LIVE');
    expect(phaseOf({ status: 'ACTIVE', expiresAt: now }, now)).toBe('GRACE');
    expect(phaseOf({ status: 'ACTIVE', expiresAt: new Date(now.getTime() - 71 * hour) }, now)).toBe('GRACE');
    expect(phaseOf({ status: 'ACTIVE', expiresAt: new Date(now.getTime() - 72 * hour) }, now)).toBe('DUE_FOR_PURGE');
    expect(phaseOf({ status: 'UNDER_REVIEW', expiresAt: new Date(now.getTime() - 90 * hour) }, now)).toBe(
      'UNDER_REVIEW',
    );
    expect(phaseOf({ status: 'SOLD', expiresAt: new Date(now.getTime() + 1000) }, now)).toBe('ENDED');
    expect(phaseOf({ status: 'REMOVED', expiresAt: new Date(now.getTime() + 1000) }, now)).toBe('ENDED');
    expect(phaseOf({ status: 'REMOVED_BY_ADMIN', expiresAt: new Date(now.getTime() + 1000) }, now)).toBe('ENDED');
    expect(phaseOf({ status: 'PURGED', expiresAt: new Date(now.getTime() - 80 * hour) }, now)).toBe('ENDED');
  });
});

describe('announcementPhaseOf', () => {
  const now = new Date('2026-12-10T12:00:00.000Z');
  const hour = 3_600_000;

  it('derives CANCELLED, SCHEDULED, LIVE, and ENDED', () => {
    expect(
      announcementPhaseOf(
        { startsAt: new Date(now.getTime() + hour), endsAt: new Date(now.getTime() + 2 * hour), cancelledAt: now },
        now,
      ),
    ).toBe('CANCELLED');
    expect(
      announcementPhaseOf(
        { startsAt: new Date(now.getTime() + hour), endsAt: new Date(now.getTime() + 2 * hour), cancelledAt: null },
        now,
      ),
    ).toBe('SCHEDULED');
    expect(
      announcementPhaseOf(
        { startsAt: new Date(now.getTime() - hour), endsAt: new Date(now.getTime() + hour), cancelledAt: null },
        now,
      ),
    ).toBe('LIVE');
    expect(
      announcementPhaseOf(
        { startsAt: new Date(now.getTime() - 2 * hour), endsAt: now, cancelledAt: null },
        now,
      ),
    ).toBe('ENDED');
  });
});

describe('suggestionWord', () => {
  it('segments Thai and mixed queries and skips filler words, single chars, and numbers', () => {
    expect(suggestionWord('พัดลมตั้งพื้น')).toBe('พัดลม');
    expect(suggestionWord('หาพัดลม')).toBe('พัดลม');
    expect(suggestionWord('ตู้เย็นสองประตู')).toBe('ตู้');
    expect(suggestionWord('หาตู้เย็น')).toBe('ตู้');
    expect(suggestionWord('ขาย มือสอง')).toBeNull();
    expect(suggestionWord('iPad 9')).toBe('iPad');
    expect(suggestionWord('12345')).toBeNull();
    expect(suggestionWord('a')).toBeNull();
  });
});

describe('extractSuggestionWords', () => {
  it('keeps whole word groups and their first word, never inner pieces', () => {
    const words = extractSuggestionWords('ตู้เย็นมินิ Hatari 16 นิ้ว ใช้งานได้ปกติ');
    expect(words).toContain('ตู้เย็นมินิ');
    expect(words).not.toContain('มินิ');
    expect(words).not.toContain('ตู้'); // one letter plus marks
    expect(extractSuggestionWords('พัดลมตั้งโต๊ะ')).toEqual(expect.arrayContaining(['พัดลมตั้งโต๊ะ', 'พัดลม']));
    expect(extractSuggestionWords('ขายด่วนพัดลมราคาถูก')).toEqual(['พัดลม']);
    expect(words).toContain('hatari');
    expect(words).not.toContain('16');
    expect(words).not.toContain('นิ้ว');
    expect(words.some((w) => w.startsWith('ใช้งาน') || w.endsWith('ปกติ'))).toBe(false);
  });

  it('never joins words separated by punctuation', () => {
    const words = extractSuggestionWords('rice-cooker');
    expect(words).toEqual(expect.arrayContaining(['rice', 'cooker']));
    expect(words).not.toContain('ricecooker');
  });

  it('returns each candidate once, lower-cased and NFC', () => {
    expect(extractSuggestionWords('Sharp sharp SHARP')).toEqual(['sharp']);
  });

  it('drops handles, links and IDs whole, and single characters', () => {
    const words = extractSuggestionWords('@somchai99 a52 line.me/abc http://x.co x ตู้เย็น');
    expect(words).toContain('ตู้เย็น');
    expect(words.some((w) => /somchai|line|abc|http|a52|\d/.test(w))).toBe(false);
    expect(words).not.toContain('x');
  });
});

describe('pickSuggestions', () => {
  it('keeps candidates at the seller minimum, drops inner fragments and ranks by sellers', () => {
    const picked = pickSuggestions(
      new Map([
        ['ตู้', 3],
        ['ตู้เย็น', 2],
        ['เย็น', 2],
        ['หม้อ', 2],
        ['หม้อหุง', 2],
        ['หม้อหุงข้าว', 2],
        ['ไมโครเวฟ', 1],
      ]),
    ).map((s) => s.text);
    expect(picked[0]).toBe('ตู้');
    expect(picked).toEqual(expect.arrayContaining(['ตู้เย็น', 'หม้อ', 'หม้อหุงข้าว']));
    expect(picked).not.toContain('เย็น');
    expect(picked).not.toContain('หม้อหุง');
    // Used by one seller: offered only while the minimum is 1, and then ranked last.
    if (LIMITS.searchSuggestionMinSellers <= 1) expect(picked.at(-1)).toBe('ไมโครเวฟ');
    else expect(picked).not.toContain('ไมโครเวฟ');
  });
});
