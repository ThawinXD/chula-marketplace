import { codePointLength, LIMITS } from "@chula-marketplace/shared";
import { describe, expect, it } from "vitest";
import {
  accountAgeDaysFromIso,
  clipThaiTitle,
  formatAccountAgeDaysThai,
  formatDurationUntilThai,
  formatIctDateStamp,
  formatPriceThb,
  formatTimeRemainingThai,
  formatTimeUntilThai,
  formatUpdatedAgoThai,
  fromIctDateTimeInput,
  hoursFromRetryAfter,
  ictDateRangeToIso,
  initialOfName,
  maskEmail,
  parseSessionDevice,
  sanitizeReturnTo,
  splitThaiWordsForWrap,
  toIctDateTimeInput,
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
      coverImage: "",
    });
    const v2 = computeOgCardVersion({
      title: "พัดลม",
      priceThb: 350,
      categoryName: "เครื่องใช้ไฟฟ้า",
      dormName: "ตึกจำปา",
      coverImage: "",
    });
    const v3 = computeOgCardVersion({
      title: "พัดลม",
      priceThb: 300,
      categoryName: "เครื่องใช้ไฟฟ้า",
      dormName: "ตึกจำปา",
      coverImage: "",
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

  it("masks email addresses keeping only first local char and domain", () => {
    expect(maskEmail("nat.s@student.chula.ac.th")).toBe("n•••••@student.chula.ac.th");
    expect(maskEmail("a@chula.ac.th")).toBe("a•••••@chula.ac.th");
    expect(maskEmail(null)).toBe("—");
    expect(maskEmail("invalid")).toBe("—");
  });

  it("formats export date stamps in Asia/Bangkok timezone", () => {
    expect(formatIctDateStamp(new Date("2026-12-15T18:00:00.000Z"))).toBe("2026-12-16");
    expect(formatIctDateStamp(new Date("2026-12-15T10:00:00.000Z"))).toBe("2026-12-15");
  });

  it("parses session user-agents into device label and category", () => {
    expect(
      parseSessionDevice(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toEqual({ label: "iPhone · Safari", kind: "mobile" });
    expect(
      parseSessionDevice(
        "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
      ),
    ).toEqual({ label: "Android · Chrome", kind: "mobile" });
    expect(
      parseSessionDevice(
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
      ),
    ).toEqual({ label: "Windows · Edge", kind: "desktop" });
    expect(parseSessionDevice(null)).toEqual({
      label: "อุปกรณ์ไม่ทราบชนิด",
      kind: "desktop",
    });
  });

  it("converts between UTC ISO strings and Asia/Bangkok datetime inputs", () => {
    expect(toIctDateTimeInput("2026-12-15T02:12:00.000Z")).toBe("2026-12-15T09:12");
    expect(fromIctDateTimeInput("2026-12-15T09:12")).toBe("2026-12-15T02:12:00.000Z");
    expect(fromIctDateTimeInput("invalid")).toBeNull();
    expect(ictDateRangeToIso("2026-12-01", "2026-12-05")).toEqual({
      from: "2026-11-30T17:00:00.000Z",
      to: "2026-12-05T16:59:59.000Z",
    });
  });

  it("formats account age labels from days and timestamps", () => {
    const now = new Date("2026-12-15T00:00:00.000Z");
    expect(formatAccountAgeDaysThai(3)).toBe("บัญชีอายุ 3 วัน");
    expect(formatAccountAgeDaysThai(240)).toBe("บัญชีอายุ 8 เดือน");
    expect(formatAccountAgeDaysThai(400)).toBe("บัญชีอายุ 1 ปี");
    expect(accountAgeDaysFromIso("2026-12-10T00:00:00.000Z", now)).toBe(5);
  });

  it("splits space-free Thai titles into word tokens while attaching trailing punctuation and spaces", () => {
    const tokens = splitThaiWordsForWrap("โต๊ะญี่ปุ่นพับได้ขนาดใหญ่…");
    expect(tokens.length).toBeGreaterThan(3);
    expect(tokens.join("")).toBe("โต๊ะญี่ปุ่นพับได้ขนาดใหญ่…");
    // Ellipsis stays attached to the final word so it never orphans onto a new line
    expect(tokens[tokens.length - 1]?.endsWith("…")).toBe(true);

    const mixed = splitThaiWordsForWrap("ที่ตั้งน้ำดื่ม ปั๊มน้ำ");
    expect(mixed.join("")).toBe("ที่ตั้งน้ำดื่ม ปั๊มน้ำ");
    expect(mixed.some((t) => t.endsWith(" "))).toBe(true);
    expect(mixed.every((t) => !t.startsWith(" "))).toBe(true);
  });

  it("formats a countdown after a lead-in without repeating เหลือ", () => {
    const now = new Date("2026-12-16T00:00:00Z");
    const at = (hours: number) => new Date(now.getTime() + hours * 3_600_000).toISOString();
    expect(formatDurationUntilThai(at(13 * 24 - 1), now)).toBe("13 วัน");
    expect(formatDurationUntilThai(at(53), now)).toBe("2 วัน 5 ชม.");
    expect(formatDurationUntilThai(at(48), now)).toBe("2 วัน");
    expect(formatDurationUntilThai(at(5.5), now)).toBe("6 ชม.");
    expect(formatDurationUntilThai(at(-1), now)).toBeNull();
    expect(formatTimeUntilThai("หมดอายุใน", at(13 * 24), now)).toBe("หมดอายุใน 13 วัน");
    expect(formatTimeUntilThai("รูปจะถูกลบใน", at(53), now)).toBe("รูปจะถูกลบใน 2 วัน 5 ชม.");
    expect(formatTimeUntilThai("หมดอายุใน", at(-1), now)).toBe("หมดเวลาแล้ว");
    expect(formatTimeUntilThai("หมดอายุใน", at(30), now)).not.toContain("เหลือ");
    expect(formatTimeRemainingThai(at(13 * 24), now)).toBe("เหลือ 13 วัน");
  });

  it("never splits combining Thai marks in clipThaiTitle single-token fallback", () => {
    // 10 ASCII chars + "ก่" (2 code points) + "bbb": a 12-code-point budget leaves 11 code points,
    // so code-point slicing would slice between "ก" and "่"; grapheme slicing stops before "ก่".
    const singleLongToken = "aaaaaaaaaaก่bbb";
    expect(clipThaiTitle(singleLongToken, 12)).toBe("aaaaaaaaaa…");
  });
});
