import { codePointLength, LIMITS } from "@chula-marketplace/shared";
import { describe, expect, it } from "vitest";
import {
  clipThaiTitle,
  formatPriceThb,
  formatUpdatedAgoThai,
  hoursFromRetryAfter,
  initialOfName,
  sanitizeReturnTo,
} from "./format";
import { computeOgCardVersion } from "./og-version";

describe("format helpers", () => {
  it("clips long Thai titles on word boundaries within code-point limit", () => {
    const longTitle =
      "พัดลมตั้งพื้น Hatari 16 นิ้ว ที่ตั้งไว้ในห้องน้ำและปั๊มน้ำสภาพใหม่มากใช้งานแค่เดือนเดียวพร้อมกล่องครบชุด";
    const clipped = clipThaiTitle(longTitle, LIMITS.ogTitleMaxChars);
    expect(clipped.endsWith("…")).toBe(true);
    expect(codePointLength(clipped)).toBeLessThanOrEqual(LIMITS.ogTitleMaxChars);
  });

  it("keeps short titles unchanged", () => {
    expect(clipThaiTitle("พัดลมตั้งพื้น 16 นิ้ว", 60)).toBe("พัดลมตั้งพื้น 16 นิ้ว");
  });

  it("formats THB prices including zero", () => {
    expect(formatPriceThb(0)).toBe("฿0");
    expect(formatPriceThb(1250)).toBe("฿1,250");
  });

  it("computes at least 1 hour from Retry-After seconds", () => {
    expect(hoursFromRetryAfter(undefined)).toBe(1);
    expect(hoursFromRetryAfter(60)).toBe(1);
    expect(hoursFromRetryAfter(3601)).toBe(2);
  });

  it("blocks open redirects in sanitizeReturnTo", () => {
    expect(sanitizeReturnTo("/items/123?tab=1")).toBe("/items/123?tab=1");
    expect(sanitizeReturnTo("//evil.com/phish")).toBe("/");
    expect(sanitizeReturnTo("/\\evil.com")).toBe("/");
    expect(sanitizeReturnTo("https://evil.com")).toBe("/");
    expect(sanitizeReturnTo("/ok\r\nSet-Cookie: x=1")).toBe("/");
  });

  it("skips Thai leading vowels when extracting avatar initial", () => {
    expect(initialOfName("เก่ง")).toBe("ก");
    expect(initialOfName("สมชาย")).toBe("ส");
    expect(initialOfName("alice")).toBe("A");
    expect(initialOfName(null)).toBe("ผ");
  });

  it("computes deterministic 8-hex OG card version sensitive only to card fields", () => {
    const v1 = computeOgCardVersion({
      title: "พัดลม",
      priceThb: 350,
      categoryName: "เครื่องใช้ไฟฟ้า",
      dormName: "ตึกจำปา",
    });
    const v2 = computeOgCardVersion({
      title: "พัดลม",
      priceThb: 350,
      categoryName: "เครื่องใช้ไฟฟ้า",
      dormName: "ตึกจำปา",
    });
    const v3 = computeOgCardVersion({
      title: "พัดลม",
      priceThb: 300,
      categoryName: "เครื่องใช้ไฟฟ้า",
      dormName: "ตึกจำปา",
    });
    expect(v1).toMatch(/^[0-9a-f]{8}$/);
    expect(v1).toBe(v2);
    expect(v1).not.toBe(v3);
  });

  it("formats cached offline timestamp copy", () => {
    const now = new Date("2026-12-15T06:10:00.000Z");
    expect(formatUpdatedAgoThai("2026-12-15T06:00:00.000Z", now)).toBe(
      "อัปเดตล่าสุด 10 นาทีที่แล้ว",
    );
    expect(formatUpdatedAgoThai("2026-12-15T06:09:40.000Z", now)).toBe(
      "อัปเดตล่าสุดเมื่อสักครู่",
    );
  });
});
