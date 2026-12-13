import { describe, expect, it } from 'vitest';
import {
  cleanMultiline,
  cleanSingleLine,
  codePointLength,
  customNameOf,
  hasDisallowedTakedownPii,
  normalizeAnnouncementLinkUrl,
  publicNameOf,
} from '../src/index.ts';

describe('text normalization', () => {
  it('NFC-normalizes and strips control characters on single-line text', () => {
    const decomposed = 'e\u0301'; // e + combining acute
    expect(cleanSingleLine(`  ${decomposed}\u0000\t\n  hello  `)).toBe('\u00e9 hello');
  });

  it('preserves line breaks in multiline text while stripping other control chars', () => {
    expect(cleanMultiline('line 1\r\nline\u0007 2\rline 3')).toBe('line 1\nline 2\nline 3');
  });

  it('counts length in Unicode code points', () => {
    expect(codePointLength('😀')).toBe(1);
    expect(codePointLength('ตู้เย็น')).toBe(7);
  });
});

describe('publicNameOf', () => {
  it('formats Thai and English given names with family-name initial', () => {
    expect(publicNameOf({ given_name: 'ณัฐ', family_name: 'สมใจ' })).toBe('ณัฐ ส.');
    expect(publicNameOf({ given_name: 'Nat', family_name: 'somjai' })).toBe('Nat S.');
  });

  it('skips Thai leading vowels when selecting the family-name initial', () => {
    expect(publicNameOf({ given_name: 'ณัฐ', family_name: 'เจริญสุข' })).toBe('ณัฐ จ.');
    expect(publicNameOf({ given_name: 'ณัฐ', family_name: 'แสงทอง' })).toBe('ณัฐ ส.');
    expect(publicNameOf({ given_name: 'ณัฐ', family_name: 'โอภาส' })).toBe('ณัฐ อ.');
    expect(publicNameOf({ given_name: 'ณัฐ', family_name: 'ไพบูลย์' })).toBe('ณัฐ พ.');
    expect(publicNameOf({ given_name: 'ณัฐ', family_name: 'ใจดี' })).toBe('ณัฐ จ.');
  });

  it('returns null when given_name is missing or blank', () => {
    expect(publicNameOf({})).toBeNull();
    expect(publicNameOf({ given_name: '   ', family_name: 'สมใจ' })).toBeNull();
  });

  it('truncates long given names to 30 code points and handles missing family name', () => {
    const longGiven = 'ก'.repeat(40);
    expect(publicNameOf({ given_name: longGiven })).toBe('ก'.repeat(30));
    expect(publicNameOf({ given_name: longGiven, family_name: 'สมใจ' })).toBe(`${'ก'.repeat(30)} ส.`);
  });
});

describe('customNameOf', () => {
  it('accepts clean Thai and English nicknames and resets empty input to null', () => {
    expect(customNameOf('')).toEqual({ ok: true, value: null });
    expect(customNameOf('   ')).toEqual({ ok: true, value: null });
    expect(customNameOf('พี่ณัฐ จำปา')).toEqual({ ok: true, value: 'พี่ณัฐ จำปา' });
    expect(customNameOf('Nat Champi')).toEqual({ ok: true, value: 'Nat Champi' });
  });

  it('rejects nicknames over 20 code points', () => {
    expect(customNameOf('ก'.repeat(20))).toEqual({ ok: true, value: 'ก'.repeat(20) });
    expect(customNameOf('ก'.repeat(21))).toEqual({ ok: false, reason: 'LENGTH' });
  });

  it('rejects names that look like contact details', () => {
    const disallowed = [
      'nat@chula',
      'https://lin.ee/a',
      'www.example.com',
      '0812345678',
      '081-234-5678',
      'nat.champa',
      'nat_champa',
      'LINE nat',
      'ig nat',
      'insta nat',
      'fb nat',
      'แอดไลน์มานะ',
      'ทักไอจี',
      'ทักเฟส',
      'โทรมาได้เลย',
      'ขอเบอร์',
    ];
    for (const candidate of disallowed) {
      expect(customNameOf(candidate), candidate).toEqual({ ok: false, reason: 'CONTACT_INFO' });
    }
  });
});

describe('takedown reference PII check', () => {
  it('allows neutral document references and rejects emails or Thai phone numbers', () => {
    expect(hasDisallowedTakedownPii('หนังสือที่ ศธ 0512/2569')).toBe(false);
    expect(hasDisallowedTakedownPii('DMCA-2026-0042')).toBe(false);
    expect(hasDisallowedTakedownPii('sender@example.com')).toBe(true);
    expect(hasDisallowedTakedownPii('Call 081-234-5678')).toBe(true);
    expect(hasDisallowedTakedownPii('021234567')).toBe(true);
    expect(hasDisallowedTakedownPii('+66812345678')).toBe(true);
    expect(hasDisallowedTakedownPii('Call +66 81-234-5678')).toBe(true);
    expect(hasDisallowedTakedownPii('Tel +66 2 123 4567')).toBe(true);
  });
});

describe('normalizeAnnouncementLinkUrl', () => {
  it('accepts site-relative paths and https URLs without credentials', () => {
    expect(normalizeAnnouncementLinkUrl('/legal/terms')).toBe('/legal/terms');
    expect(normalizeAnnouncementLinkUrl('https://example.com/notice')).toBe('https://example.com/notice');
  });

  it('rejects protocol-relative URLs, javascript URLs, http URLs, and credentials', () => {
    expect(normalizeAnnouncementLinkUrl('//evil.example/path')).toBeNull();
    expect(normalizeAnnouncementLinkUrl('/\\evil.example')).toBeNull();
    expect(normalizeAnnouncementLinkUrl('javascript:alert(1)')).toBeNull();
    expect(normalizeAnnouncementLinkUrl('http://example.com/notice')).toBeNull();
    expect(normalizeAnnouncementLinkUrl('https://user:pass@example.com/notice')).toBeNull();
    expect(normalizeAnnouncementLinkUrl(`https://example.com/${'a'.repeat(200)}`)).toBeNull();
  });
});
