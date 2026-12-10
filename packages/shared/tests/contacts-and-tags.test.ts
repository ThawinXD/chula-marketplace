import { describe, expect, it } from 'vitest';
import { normalizeContactLinks, normalizeTag, normalizeTags } from '../src/index.ts';

describe('normalizeContactLinks', () => {
  it('normalizes LINE IDs and allowlisted LINE URLs', () => {
    expect(normalizeContactLinks({ line: 'Nat.Chula_1' })).toEqual({
      ok: true,
      value: { line: 'https://line.me/ti/p/~nat.chula_1' },
    });
    expect(normalizeContactLinks({ line: 'https://lin.ee/AbCdEf?utm_source=x#top' })).toEqual({
      ok: true,
      value: { line: 'https://lin.ee/AbCdEf' },
    });
  });

  it('normalizes Instagram handles (with or without @) and URLs', () => {
    expect(normalizeContactLinks({ instagram: '@Nat.Dorm' })).toEqual({
      ok: true,
      value: { instagram: 'https://www.instagram.com/Nat.Dorm/' },
    });
    expect(normalizeContactLinks({ instagram: 'https://instagram.com/nat_dorm/?hl=en' })).toEqual({
      ok: true,
      value: { instagram: 'https://www.instagram.com/nat_dorm/' },
    });
  });

  it('normalizes Facebook URLs and preserves query only for profile.php?id=', () => {
    expect(
      normalizeContactLinks({ facebook: 'https://www.facebook.com/nat.chula?mibextid=123#frag' }),
    ).toEqual({
      ok: true,
      value: { facebook: 'https://www.facebook.com/nat.chula' },
    });
    expect(
      normalizeContactLinks({ facebook: 'https://m.facebook.com/profile.php?id=100012345&foo=bar#x' }),
    ).toEqual({
      ok: true,
      value: { facebook: 'https://m.facebook.com/profile.php?id=100012345' },
    });
    expect(normalizeContactLinks({ facebook: 'https://m.me/natchula' })).toEqual({
      ok: true,
      value: { facebook: 'https://m.me/natchula' },
    });
  });

  it('rejects empty links, disallowed hosts, http, non-default ports, credentials, and XSS', () => {
    expect(normalizeContactLinks({})).toEqual({
      ok: false,
      fields: { contactLinks: 'AT_LEAST_ONE_REQUIRED' },
    });

    const invalidCases = [
      { line: 'http://line.me/ti/p/~nat' },
      { line: 'https://evil.line.me/ti/p/~nat' },
      { line: 'https://line.me:8443/ti/p/~nat' },
      { line: 'javascript:alert(1)' },
      { instagram: 'https://user:pass@instagram.com/nat' },
      { instagram: 'https://instagram.com/nat/posts' },
      { facebook: 'nat.chula' },
      { facebook: 'https://facebook.com/' },
      { facebook: 'https://facebook.com/profile.php' },
      { facebook: 'https://phishing.facebook.com.evil.com/nat' },
    ];
    for (const input of invalidCases) {
      expect(normalizeContactLinks(input).ok, JSON.stringify(input)).toBe(false);
    }
  });
});

describe('tag normalization', () => {
  it('strips leading #, collapses whitespace, lowercases Latin, preserves Thai', () => {
    expect(normalizeTag('  #iPad   Air 5 ')).toBe('ipad air 5');
    expect(normalizeTag('#ตู้เย็น มือสอง')).toBe('ตู้เย็น มือสอง');
    expect(normalizeTag('   #   ')).toBeNull();
    expect(normalizeTag('a'.repeat(31))).toBeNull();
  });

  it('deduplicates tags and enforces the 5-tag maximum', () => {
    expect(normalizeTags(['#iPad', 'ipad', 'Apple'])).toEqual({
      ok: true,
      value: ['ipad', 'apple'],
    });
    expect(normalizeTags(['a', 'b', 'c', 'd', 'e', 'f'])).toEqual({
      ok: false,
      reason: 'TOO_MANY_TAGS',
    });
  });
});
