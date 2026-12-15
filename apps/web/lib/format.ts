import { codePointLength } from "@chula-marketplace/shared";

const BANGKOK_TZ = "Asia/Bangkok";
const thaiWordSegmenter = new Intl.Segmenter("th", { granularity: "word" });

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

export function hoursFromRetryAfter(retryAfterSec?: number): number {
  if (!retryAfterSec || !Number.isFinite(retryAfterSec) || retryAfterSec <= 0) {
    return 1;
  }
  return Math.max(1, Math.ceil(retryAfterSec / 3600));
}

/**
 * Clips text to at most `maxCodePoints` code points, breaking on Thai word boundaries
 * with Intl.Segmenter so Thai words are never split mid-word.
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
    return `${[...normalized].slice(0, budget).join("").trimEnd()}…`;
  }
  return `${trimmed}…`;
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
