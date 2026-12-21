import { codePointLength } from "@chula-marketplace/shared";

const BANGKOK_TZ = "Asia/Bangkok";
const thaiWordSegmenter = new Intl.Segmenter("th", { granularity: "word" });
const thaiGraphemeSegmenter = new Intl.Segmenter("th", { granularity: "grapheme" });

const shortDateFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: BANGKOK_TZ,
  day: "numeric",
  month: "short",
});

const fullDateFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: BANGKOK_TZ,
  day: "numeric",
  month: "short",
  year: "numeric",
});

const shortDateTimeFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: BANGKOK_TZ,
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dateTimeFormatter = new Intl.DateTimeFormat("th-TH", {
  timeZone: BANGKOK_TZ,
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatPriceThb(priceThb: number): string {
  return `฿${priceThb.toLocaleString("th-TH")}`;
}

export function formatThaiShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return shortDateFormatter.format(d);
}

export function formatThaiDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return fullDateFormatter.format(d);
}

export function formatThaiDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return dateTimeFormatter.format(d);
}

export function formatThaiShortDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return shortDateTimeFormatter.format(d);
}

export function formatAccountAgeDaysThai(days: number): string {
  const safeDays = Math.max(0, Math.floor(days));
  if (safeDays < 30) return `บัญชีอายุ ${safeDays} วัน`;
  if (safeDays < 365) return `บัญชีอายุ ${Math.floor(safeDays / 30)} เดือน`;
  return `บัญชีอายุ ${Math.floor(safeDays / 365)} ปี`;
}

export function accountAgeDaysFromIso(createdAtIso: string, now: Date = new Date()): number {
  const createdMs = Date.parse(createdAtIso);
  if (Number.isNaN(createdMs)) return 0;
  return Math.max(0, Math.floor((now.getTime() - createdMs) / 86_400_000));
}

export function formatRelativeThaiTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diffMs = Math.max(0, now.getTime() - d.getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "เมื่อสักครู่";
  if (minutes < 60) return `${minutes} นาที`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} ชม.`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `${days} วัน`;
  return formatThaiShortDate(iso);
}

export function formatUpdatedAgoThai(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diffMs = Math.max(0, now.getTime() - d.getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "อัปเดตล่าสุดเมื่อสักครู่";
  if (minutes < 60) return `อัปเดตล่าสุด ${minutes} นาทีที่แล้ว`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `อัปเดตล่าสุด ${hours} ชม.ที่แล้ว`;
  const days = Math.floor(hours / 24);
  if (days < 14) return `อัปเดตล่าสุด ${days} วันที่แล้ว`;
  return `อัปเดตล่าสุด ${formatThaiShortDate(iso)}`;
}

/**
 * The time left until `targetIso` as a bare duration ("13 วัน", "2 วัน 5 ชม.", "6 ชม."), for
 * text that already has its own lead-in such as "หมดอายุใน". Under 3 days the hours are shown
 * too, because that is when the countdown matters. Returns null once the time has passed.
 */
export function formatDurationUntilThai(targetIso: string, now: Date = new Date()): string | null {
  const d = new Date(targetIso);
  if (Number.isNaN(d.getTime())) return null;
  const diffMs = d.getTime() - now.getTime();
  if (diffMs <= 0) return null;
  const hours = Math.ceil(diffMs / 3_600_000);
  if (hours < 24) return `${hours} ชม.`;
  if (hours < 72) {
    const days = Math.floor(hours / 24);
    const rest = hours % 24;
    return rest === 0 ? `${days} วัน` : `${days} วัน ${rest} ชม.`;
  }
  return `${Math.ceil(hours / 24)} วัน`;
}

/** A standalone countdown ("เหลือ 13 วัน"); use `formatDurationUntilThai` after a lead-in word. */
export function formatTimeRemainingThai(targetIso: string, now: Date = new Date()): string {
  const d = new Date(targetIso);
  if (Number.isNaN(d.getTime())) return "";
  const diffMs = d.getTime() - now.getTime();
  if (diffMs <= 0) return "หมดเวลาแล้ว";
  const hours = Math.ceil(diffMs / 3_600_000);
  if (hours < 24) return `เหลือ ${hours} ชม.`;
  const days = Math.ceil(hours / 24);
  return `เหลือ ${days} วัน`;
}

/** "หมดอายุใน 13 วัน", or "หมดเวลาแล้ว" once passed: a lead-in plus `formatDurationUntilThai`. */
export function formatTimeUntilThai(
  leadIn: string,
  targetIso: string,
  now: Date = new Date(),
): string {
  const duration = formatDurationUntilThai(targetIso, now);
  return duration ? `${leadIn} ${duration}` : "หมดเวลาแล้ว";
}

export function hoursFromRetryAfter(retryAfterSec?: number): number {
  if (!retryAfterSec || !Number.isFinite(retryAfterSec) || retryAfterSec <= 0) {
    return 1;
  }
  return Math.max(1, Math.ceil(retryAfterSec / 3600));
}

/**
 * Clips text to at most `maxCodePoints` code points, breaking on Thai word boundaries
 * with Intl.Segmenter (or whole Thai grapheme clusters when a single word exceeds the
 * budget) so Thai words and combining tone/vowel marks are never split mid-cluster.
 */
export function clipThaiTitle(raw: string, maxCodePoints: number): string {
  const normalized = raw.normalize("NFC").trim();
  if (codePointLength(normalized) <= maxCodePoints) {
    return normalized;
  }

  const budget = Math.max(1, maxCodePoints - 1); // reserve 1 code point for "…"
  let acc = "";
  let accLen = 0;

  for (const part of thaiWordSegmenter.segment(normalized)) {
    const segLen = codePointLength(part.segment);
    if (accLen + segLen > budget) {
      break;
    }
    acc += part.segment;
    accLen += segLen;
  }

  const trimmed = acc.trimEnd();
  if (trimmed.length === 0) {
    let graphemeAcc = "";
    let graphemeLen = 0;
    for (const part of thaiGraphemeSegmenter.segment(normalized)) {
      const segLen = codePointLength(part.segment);
      if (graphemeLen + segLen > budget) {
        break;
      }
      graphemeAcc += part.segment;
      graphemeLen += segLen;
    }
    const safeTrimmed = graphemeAcc.trimEnd();
    if (safeTrimmed.length > 0) {
      return `${safeTrimmed}…`;
    }
    return `${[...normalized].slice(0, budget).join("").trimEnd()}…`;
  }
  return `${trimmed}…`;
}

/**
 * Splits Thai/mixed text into word-level tokens suitable for Satori (`next/og`) flex-wrap
 * containers, keeping trailing spaces and closing punctuation attached to the preceding word
 * so wrapped lines stay flush-left and never orphan an ellipsis.
 */
export function splitThaiWordsForWrap(raw: string): string[] {
  const normalized = raw.normalize("NFC").trim();
  if (!normalized) return [];

  const tokens: string[] = [];
  for (const part of thaiWordSegmenter.segment(normalized)) {
    const seg = part.segment;
    const attachToPrev =
      tokens.length > 0 &&
      (/^[\s\u00A0]+$/.test(seg) || /^[….,;:!?)\]}"'ฯๆ]+$/.test(seg));
    if (attachToPrev) {
      tokens[tokens.length - 1] += seg;
    } else {
      tokens.push(seg);
    }
  }
  return tokens;
}

/**
 * Validates that a redirect target is a safe relative path on this origin.
 * Prevents open redirects such as `//evil.com`, `/\evil.com`, or `https://evil.com`.
 */
export function sanitizeReturnTo(raw: string | null | undefined, fallback = "/"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/")) return fallback;
  if (trimmed.startsWith("//") || trimmed.startsWith("/\\")) return fallback;
  if (/[\r\n\t]/.test(trimmed)) return fallback;
  return trimmed;
}

/** Extracts the first display character for an Avatar initial fallback. */
export function initialOfName(name: string | null | undefined): string {
  const trimmed = name?.normalize("NFC").trim() ?? "";
  if (!trimmed) return "ผ";
  // Skip Thai leading vowels (เ-ไ) when picking the initial letter if possible
  const chars = [...trimmed];
  const primary = chars.find((ch) => /\p{L}/u.test(ch) && !/[เ-ไ]/.test(ch)) ?? chars[0];
  return (primary ?? "ผ").toUpperCase();
}

/**
 * Masks the local-part of an email address (`n•••••@student.chula.ac.th`)
 * so only the first character and domain remain visible.
 */
export function maskEmail(email: string | null | undefined): string {
  const trimmed = email?.trim() ?? "";
  if (!trimmed) return "—";
  const atIndex = trimmed.indexOf("@");
  if (atIndex <= 0 || atIndex === trimmed.length - 1) return "—";
  const local = trimmed.slice(0, atIndex);
  const domain = trimmed.slice(atIndex + 1);
  const firstChar = [...local][0] ?? "";
  return `${firstChar}•••••@${domain}`;
}

/** Formats YYYY-MM-DD in Asia/Bangkok timezone (matches API data export filename). */
export function formatIctDateStamp(now: Date = new Date()): string {
  const ict = new Date(now.getTime() + 7 * 3_600_000);
  return ict.toISOString().slice(0, 10);
}

/** Converts an ISO timestamp into a `YYYY-MM-DDTHH:mm` string in Asia/Bangkok (UTC+7). */
export function toIctDateTimeInput(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16);
}

/** Parses an ICT `YYYY-MM-DDTHH:mm` input string into a UTC ISO-8601 string. */
export function fromIctDateTimeInput(value: string): string | null {
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) return null;
  const parsed = new Date(`${trimmed}:00+07:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

/** Converts an inclusive ICT `YYYY-MM-DD` date range into UTC ISO-8601 bounds. */
export function ictDateRangeToIso(
  fromDate: string,
  toDate: string,
): { from: string; to: string } | null {
  const dateRe = /^\d{4}-\d{2}-\d{2}$/;
  if (!dateRe.test(fromDate.trim()) || !dateRe.test(toDate.trim())) return null;
  const from = new Date(`${fromDate.trim()}T00:00:00+07:00`);
  const to = new Date(`${toDate.trim()}T23:59:59+07:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return null;
  return { from: from.toISOString(), to: to.toISOString() };
}

/** Formats user-agent strings consistently for the signed-in devices list. */
export function parseSessionDevice(ua: string | null | undefined): {
  label: string;
  kind: "mobile" | "desktop";
} {
  if (!ua) {
    return { label: "อุปกรณ์ไม่ทราบชนิด", kind: "desktop" };
  }

  let os = "";
  let kind: "mobile" | "desktop" = "desktop";
  if (/iPhone/i.test(ua)) {
    os = "iPhone";
    kind = "mobile";
  } else if (/iPad/i.test(ua)) {
    os = "iPad";
    kind = "mobile";
  } else if (/Android/i.test(ua)) {
    os = "Android";
    kind = "mobile";
  } else if (/Macintosh|Mac OS X/i.test(ua)) {
    os = "Mac";
  } else if (/Windows/i.test(ua)) {
    os = "Windows";
  } else if (/Linux/i.test(ua)) {
    os = "Linux";
  }

  let browser = "";
  if (/Edg\//i.test(ua)) {
    browser = "Edge";
  } else if (/Chrome\/|CriOS\//i.test(ua)) {
    browser = "Chrome";
  } else if (/Firefox\/|FxiOS\//i.test(ua)) {
    browser = "Firefox";
  } else if (/Safari\//i.test(ua)) {
    browser = "Safari";
  }

  if (os && browser) return { label: `${os} · ${browser}`, kind };
  if (os || browser) return { label: os || browser, kind };
  return { label: "เบราว์เซอร์อื่น", kind: "desktop" };
}
