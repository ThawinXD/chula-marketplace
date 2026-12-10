import { cleanSingleLine, codePointLength } from './text.ts';

export interface ContactLinks {
  line?: string;
  instagram?: string;
  facebook?: string;
}

export interface RawContactLinks {
  line?: string;
  instagram?: string;
  facebook?: string;
}

export type ContactNormalizationResult =
  | { ok: true; value: ContactLinks }
  | { ok: false; fields: Record<string, string> };

const MAX_URL_CHARS = 200;
const LINE_ID_RE = /^[A-Za-z0-9._-]{1,20}$/;
const INSTAGRAM_HANDLE_RE = /^[A-Za-z0-9._]{1,30}$/;

const LINE_HOSTS: ReadonlySet<string> = new Set(['line.me', 'lin.ee']);
const INSTAGRAM_HOSTS: ReadonlySet<string> = new Set(['instagram.com', 'www.instagram.com']);
const FACEBOOK_HOSTS: ReadonlySet<string> = new Set([
  'facebook.com',
  'www.facebook.com',
  'm.facebook.com',
  'fb.com',
  'm.me',
]);

function parseAllowlistedHttpsUrl(raw: string, allowedHosts: ReadonlySet<string>): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username !== '' || url.password !== '') return null;
  if (url.port !== '') return null;
  if (!allowedHosts.has(url.hostname.toLowerCase())) return null;
  return url;
}

function normalizeLine(raw: string): string | null {
  const cleaned = cleanSingleLine(raw);
  if (cleaned === '') return null;

  if (cleaned.includes('://')) {
    const url = parseAllowlistedHttpsUrl(cleaned, LINE_HOSTS);
    if (!url || url.pathname === '/' || url.pathname === '') return null;
    const normalized = `https://${url.hostname.toLowerCase()}${url.pathname}`;
    return codePointLength(normalized) <= MAX_URL_CHARS ? normalized : null;
  }

  if (!LINE_ID_RE.test(cleaned)) return null;
  return `https://line.me/ti/p/~${cleaned.toLowerCase()}`;
}

function normalizeInstagram(raw: string): string | null {
  const cleaned = cleanSingleLine(raw);
  if (cleaned === '') return null;

  if (cleaned.includes('://')) {
    const url = parseAllowlistedHttpsUrl(cleaned, INSTAGRAM_HOSTS);
    if (!url) return null;
    const segments = url.pathname.split('/').filter(Boolean);
    if (segments.length !== 1) return null;
    const handle = segments[0]!;
    if (!INSTAGRAM_HANDLE_RE.test(handle)) return null;
    const normalized = `https://www.instagram.com/${handle}/`;
    return codePointLength(normalized) <= MAX_URL_CHARS ? normalized : null;
  }

  const handle = cleaned.startsWith('@') ? cleaned.slice(1) : cleaned;
  if (!INSTAGRAM_HANDLE_RE.test(handle)) return null;
  return `https://www.instagram.com/${handle}/`;
}

function normalizeFacebook(raw: string): string | null {
  const cleaned = cleanSingleLine(raw);
  if (cleaned === '') return null;

  const url = parseAllowlistedHttpsUrl(cleaned, FACEBOOK_HOSTS);
  if (!url || url.pathname === '/' || url.pathname === '') return null;

  const host = url.hostname.toLowerCase();
  let normalized = `https://${host}${url.pathname}`;

  if (url.pathname.toLowerCase() === '/profile.php') {
    const profileId = url.searchParams.get('id');
    if (!profileId || profileId.trim() === '') return null;
    const params = new URLSearchParams({ id: profileId.trim() });
    normalized = `${normalized}?${params.toString()}`;
  }

  return codePointLength(normalized) <= MAX_URL_CHARS ? normalized : null;
}

/**
 * Normalizes raw LINE, Instagram and Facebook contact inputs into allowlisted https URLs.
 * At least one valid channel is required.
 */
export function normalizeContactLinks(raw: RawContactLinks): ContactNormalizationResult {
  const fields: Record<string, string> = {};
  const value: ContactLinks = {};

  if (raw.line !== undefined && cleanSingleLine(raw.line) !== '') {
    const normalized = normalizeLine(raw.line);
    if (normalized === null) {
      fields['contactLinks.line'] = 'INVALID_LINE_CONTACT';
    } else {
      value.line = normalized;
    }
  }

  if (raw.instagram !== undefined && cleanSingleLine(raw.instagram) !== '') {
    const normalized = normalizeInstagram(raw.instagram);
    if (normalized === null) {
      fields['contactLinks.instagram'] = 'INVALID_INSTAGRAM_CONTACT';
    } else {
      value.instagram = normalized;
    }
  }

  if (raw.facebook !== undefined && cleanSingleLine(raw.facebook) !== '') {
    const normalized = normalizeFacebook(raw.facebook);
    if (normalized === null) {
      fields['contactLinks.facebook'] = 'INVALID_FACEBOOK_CONTACT';
    } else {
      value.facebook = normalized;
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, fields };
  }

  if (value.line === undefined && value.instagram === undefined && value.facebook === undefined) {
    return { ok: false, fields: { contactLinks: 'AT_LEAST_ONE_REQUIRED' } };
  }

  return { ok: true, value };
}
