import { RATE_LIMITS, type DataExportAllowance } from "@chula-marketplace/shared";
import { hoursFromRetryAfter } from "../format";

export interface DataExportStatus {
  /** Next to the download button on the privacy page. */
  label: string;
  /** At the end of the account page's download row. */
  short: string;
  /** True when no download is left: the button is disabled and the text is amber. */
  exhausted: boolean;
}

/**
 * Wording for the "download my data" allowance from `GET /me`. Nothing used yet keeps the plain
 * daily limit; after that the count left is shown, and when none is left, the hours until the
 * 24-hour window resets. An API from before `dataExport` existed sends none: show the plain
 * daily limit, so the web app can deploy ahead of the API.
 */
export function dataExportStatus(allowance: DataExportAllowance | undefined): DataExportStatus {
  const max = allowance?.max ?? RATE_LIMITS.export.points;
  const left = allowance?.left ?? max;
  const retryAfterSec = allowance?.retryAfterSec ?? null;
  if (left <= 0) {
    const hours = hoursFromRetryAfter(retryAfterSec ?? undefined);
    return {
      label: `วันนี้ดาวน์โหลดครบ ${max} ครั้งแล้ว · ได้อีกครั้งในอีก ${hours} ชั่วโมง`,
      short: `ครบ ${max} ครั้งแล้ว`,
      exhausted: true,
    };
  }
  if (left < max) {
    return {
      label: `วันนี้ดาวน์โหลดได้อีก ${left} ครั้ง`,
      short: `เหลือ ${left} ครั้ง`,
      exhausted: false,
    };
  }
  return { label: `ได้วันละ ${max} ครั้ง`, short: "JSON", exhausted: false };
}
