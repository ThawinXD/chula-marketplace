import { describe, expect, it } from "vitest";
import {
  TAKEDOWN_CHANNEL_LABELS,
  TAKEDOWN_CHANNEL_VIA_LABELS,
  accessLogTargetLabel,
  adminErrorCopy,
  adminItemStateWithDate,
  adminItemStatusLabel,
  extractItemIdFromInput,
  formatAdminRelativeTime,
  shortHexId,
} from "./admin";

const SAMPLE_UUID = "0b0c7a52-5d0e-4a8e-9f3b-2f6d1c9e8a41";

describe("admin copy and parsing helpers", () => {
  it("extracts item UUID from bare UUIDs and marketplace item URLs", () => {
    expect(extractItemIdFromInput(SAMPLE_UUID)).toBe(SAMPLE_UUID);
    expect(extractItemIdFromInput(`https://taladhor.example/items/${SAMPLE_UUID}?ref=share`)).toBe(
      SAMPLE_UUID,
    );
    expect(extractItemIdFromInput(`/items/${SAMPLE_UUID}#top`)).toBe(SAMPLE_UUID);
    expect(extractItemIdFromInput("พัดลมตั้งพื้น")).toBeNull();
    expect(extractItemIdFromInput("")).toBeNull();
  });

  it("formats short 4-hex display IDs", () => {
    expect(shortHexId(SAMPLE_UUID)).toBe("#0b0c");
  });

  it("maps context-specific admin error copy", () => {
    expect(adminErrorCopy("INVALID_STATE", "release_hold")).toContain("ไม่ได้ระงับไว้แล้ว");
    expect(adminErrorCopy("INVALID_STATE", "announcement")).toContain("เริ่มแสดงหรือสิ้นสุดแล้ว");
    expect(adminErrorCopy("VALIDATION_FAILED", "takedown_reference")).toContain("อีเมลหรือเบอร์โทร");
    expect(adminErrorCopy("VALIDATION_FAILED", "access_logs")).toContain("31 วัน");
    expect(adminErrorCopy("ANNOUNCEMENT_OVERLAP", "announcement", { overlapMessage: "custom" })).toBe(
      "custom",
    );
    expect(adminErrorCopy("OFFLINE")).toContain("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้");
  });
});

describe("admin listing and log labels", () => {
  it("names a listing's state with its date", () => {
    expect(adminItemStatusLabel("UNDER_REVIEW", "UNDER_REVIEW")).toBe("รอตรวจ");
    expect(
      adminItemStateWithDate({
        phase: "ENDED",
        status: "REMOVED_BY_ADMIN",
        endedAt: "2026-12-04T07:20:00.000Z",
      }),
    ).toBe("ลบโดยผู้ดูแล 4 ธ.ค.");
    expect(
      adminItemStateWithDate({ phase: "ENDED", status: "REMOVED", endedAt: "2026-12-02T03:00:00.000Z" }),
    ).toBe("สิ้นสุด 2 ธ.ค.");
    expect(adminItemStateWithDate({ phase: "LIVE", status: "ACTIVE", endedAt: null })).toBe("แสดงอยู่");
  });

  it("prefixes access log targets whose kind the event type fixes", () => {
    expect(accessLogTargetLabel("LISTING_CREATED", SAMPLE_UUID)).toBe("ประกาศ #0b0c");
    expect(accessLogTargetLabel("USER_BANNED", SAMPLE_UUID)).toBe("ผู้ใช้ #0b0c");
    expect(accessLogTargetLabel("TAKEDOWN_DECIDED", SAMPLE_UUID)).toBe("คำขอ #0b0c");
    expect(accessLogTargetLabel("AUTH_LOGOUT", SAMPLE_UUID)).toBe("#0b0c");
    expect(accessLogTargetLabel("IMAGES_PURGED", SAMPLE_UUID)).toBe("#0b0c");
  });

  it("formats relative times with ที่แล้ว", () => {
    const now = new Date("2026-12-05T12:00:00.000Z");
    expect(formatAdminRelativeTime("2026-12-05T10:00:00.000Z", now)).toBe("2 ชม.ที่แล้ว");
    expect(formatAdminRelativeTime("2026-12-05T11:59:50.000Z", now)).toBe("เมื่อสักครู่");
    expect(formatAdminRelativeTime("2026-11-01T12:00:00.000Z", now)).toBe("1 พ.ย.");
  });

  it("reads takedown channels in a sentence", () => {
    expect(TAKEDOWN_CHANNEL_LABELS.EMAIL).toBe("อีเมล");
    expect(TAKEDOWN_CHANNEL_VIA_LABELS.EMAIL).toBe("ทางอีเมล");
  });
});
