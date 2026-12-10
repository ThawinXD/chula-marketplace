import { describe, expect, it } from 'vitest';
import { announcementPhaseOf, phaseOf, suggestionWord } from '../src/index.ts';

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
