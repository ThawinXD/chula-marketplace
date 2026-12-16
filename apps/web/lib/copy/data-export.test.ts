import { describe, expect, it } from "vitest";
import { dataExportStatus } from "./data-export";

describe("dataExportStatus", () => {
  it("keeps the plain daily limit when no download was used yet", () => {
    expect(dataExportStatus({ left: 3, max: 3, retryAfterSec: null })).toEqual({
      label: "ได้วันละ 3 ครั้ง",
      short: "JSON",
      exhausted: false,
    });
  });

  it("says how many downloads are left once some were used", () => {
    expect(dataExportStatus({ left: 2, max: 3, retryAfterSec: null })).toEqual({
      label: "วันนี้ดาวน์โหลดได้อีก 2 ครั้ง",
      short: "เหลือ 2 ครั้ง",
      exhausted: false,
    });
    expect(dataExportStatus({ left: 1, max: 3, retryAfterSec: null }).short).toBe("เหลือ 1 ครั้ง");
  });

  it("falls back to the plain daily limit when an older API sends no allowance", () => {
    expect(dataExportStatus(undefined)).toEqual({ label: "ได้วันละ 3 ครั้ง", short: "JSON", exhausted: false });
  });

  it("says the limit is used up and when downloading works again", () => {
    expect(dataExportStatus({ left: 0, max: 3, retryAfterSec: 4 * 3600 + 60 })).toEqual({
      label: "วันนี้ดาวน์โหลดครบ 3 ครั้งแล้ว · ได้อีกครั้งในอีก 5 ชั่วโมง",
      short: "ครบ 3 ครั้งแล้ว",
      exhausted: true,
    });
  });
});
