import { LIMITS } from './limits.ts';

// Thai leading vowels precede the consonant they follow in speech and are skipped for initials.
const THAI_LEADING_VOWELS = /[เ-ไ]/;

// Control characters (except newline when multiline text is allowed).
const CONTROL_CHARS_ALL = /\p{Cc}/gu;
const CONTROL_CHARS_EXCEPT_LF = /(?!\n)\p{Cc}/gu;

const CONTACT_HINTS: readonly RegExp[] = [
  /@/,
  /:\/\//,
  /www\./i,
  /\d[\d\s-]{5,}\d/, // 7+ digits: phone numbers
  /[a-z0-9]+[._][a-z0-9._]+/i, // handle-like tokens such as nat.champa
  /(^|[^a-z])(line|ig|insta(gram)?|fb|facebook|tel|wa)([^a-z]|$)/i,
  /ไลน์|ไอจี|เฟส|โทร|เบอร์/,
];

const THAI_PHONE_RE = /(^|\D)(?:0\d(?:[\s-]?\d){7,8}|\+66[\s-]?\d(?:[\s-]?\d){7,9})(\D|$)/;
const SITE_RELATIVE_PATH_RE = /^\/[^/\\\s]/;

export function codePointLength(value: string): number {
  return [...value].length;
}

/** Unicode NFC normalization, control-character removal, whitespace collapsing and trimming. */
export function cleanSingleLine(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.normalize('NFC').replace(CONTROL_CHARS_ALL, '').replace(/\s+/g, ' ').trim();
}

/** Unicode NFC normalization preserving line breaks, stripping other control characters. */
export function cleanMultiline(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARS_EXCEPT_LF, '')
    .trim();
}

/**
 * Derives the default public seller name (given name + family-name initial) from Google ID token
 * claims, skipping Thai leading vowels and combining marks when picking the initial.
 */
export function publicNameOf(claims: { given_name?: unknown; family_name?: unknown }): string | null {
  const given = [...cleanSingleLine(claims.given_name)]
    .slice(0, LIMITS.publicNameGivenMaxChars)
    .join('')
    .trim();
  if (!given) return null;
  const initial = [...cleanSingleLine(claims.family_name)].find(
    (ch) => /\p{L}/u.test(ch) && !THAI_LEADING_VOWELS.test(ch),
  );
  return initial ? `${given} ${initial.toLocaleUpperCase('en')}.` : given;
}

export type CustomNameResult =
  | { ok: true; value: string | null }
  | { ok: false; reason: 'LENGTH' | 'CONTACT_INFO' };

/**
 * Validates and normalizes an optional seller nickname.
 * Empty input resets to null (falling back to the Google short name).
 * Rejects names longer than 20 code points or containing contact-like details.
 */
export function customNameOf(value: unknown): CustomNameResult {
  const cleaned = cleanSingleLine(value);
  if (cleaned === '') return { ok: true, value: null };
  if (codePointLength(cleaned) > LIMITS.customNameMaxChars) {
    return { ok: false, reason: 'LENGTH' };
  }
  if (CONTACT_HINTS.some((re) => re.test(cleaned))) {
    return { ok: false, reason: 'CONTACT_INFO' };
  }
  return { ok: true, value: cleaned };
}

/** Rejects email addresses and Thai phone numbers in takedown register references. */
export function hasDisallowedTakedownPii(reference: string): boolean {
  return reference.includes('@') || THAI_PHONE_RE.test(reference);
}

/**
 * Validates and normalizes an optional site announcement link.
 * Accepts either a site-relative path starting with `/` (never `//` or `/\`) or an `https://` URL
 * without embedded credentials, up to 200 code points.
 */
export function normalizeAnnouncementLinkUrl(raw: string): string | null {
  const trimmed = raw.normalize('NFC').replace(CONTROL_CHARS_ALL, '').trim();
  if (trimmed === '' || codePointLength(trimmed) > LIMITS.announcementLinkMaxChars) return null;

  if (trimmed.startsWith('/')) {
    if (!SITE_RELATIVE_PATH_RE.test(trimmed) || /\s/.test(trimmed)) return null;
    return trimmed;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:') return null;
  if (parsed.username !== '' || parsed.password !== '') return null;
  const href = parsed.toString();
  if (codePointLength(href) > LIMITS.announcementLinkMaxChars) return null;
  return href;
}
