import { describe, expect, it } from "vitest";
import { adminErrorCopy, extractItemIdFromInput, shortHexId } from "./admin";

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
