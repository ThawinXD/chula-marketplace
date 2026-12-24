import { customNameOf, LIMITS } from "@chula-marketplace/shared";
import { describe, expect, it } from "vitest";
import {
  customNameContactKind,
  customNameErrorCopy,
  errorPageBody,
  notificationEmailErrorCopy,
  accountErrorCopy,
  OFFLINE_BANNER_COPY,
} from "./errors";

describe("customNameErrorCopy", () => {
  it("says the length limit for a long name", () => {
    expect(customNameErrorCopy("LENGTH", "x".repeat(30))).toContain(
      String(LIMITS.customNameMaxChars),
    );
  });

  it.each([
    ["ณัฐ ไลน์ nat.champa", "ชื่อนี้มีไอดีไลน์ ใส่ช่องทางติดต่อในประกาศแทน"],
    ["nat line natty", "ชื่อนี้มีไอดีไลน์ ใส่ช่องทางติดต่อในประกาศแทน"],
    ["ณัฐ 081-234-5678", "ชื่อนี้มีเบอร์โทร ใส่ช่องทางติดต่อในประกาศแทน"],
    ["https://x.co/nat", "ชื่อนี้มีลิงก์ ใส่ช่องทางติดต่อในประกาศแทน"],
    ["www.nat.com", "ชื่อนี้มีลิงก์ ใส่ช่องทางติดต่อในประกาศแทน"],
  ])("names what it found in %s", (name, copy) => {
    // Every example is one the shared validator rejects, so the copy is never shown for a valid name.
    expect(customNameOf(name)).toEqual({ ok: false, reason: "CONTACT_INFO" });
    expect(customNameErrorCopy("CONTACT_INFO", name)).toBe(copy);
  });

  it("falls back to generic wording when it can't tell what the contact detail is", () => {
    for (const name of ["nat.champa", "@nat", "ig nat", "เบอร์ณัฐ"]) {
      expect(customNameOf(name).ok).toBe(false);
      expect(customNameContactKind(name)).toBeNull();
      expect(customNameErrorCopy("CONTACT_INFO", name)).toBe(
        "ชื่อนี้ดูเหมือนช่องทางติดต่อ ใส่ช่องทางติดต่อในประกาศแทน",
      );
    }
  });

  it("does not read 'line' inside another word as LINE", () => {
    expect(customNameContactKind("Caroline")).toBeNull();
  });
});

describe("errorPageBody", () => {
  it("ends with the reference code when the error has a digest", () => {
    expect(errorPageBody("7f3a91c2")).toBe(
      "ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง ถ้ายังไม่ได้ แจ้งทีมพร้อมรหัสอ้างอิง 7f3a91c2",
    );
  });

  it("stops before the reference sentence when there is no digest", () => {
    expect(errorPageBody(undefined)).toBe("ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง");
    expect(errorPageBody("")).toBe("ระบบขัดข้องชั่วคราว ลองใหม่อีกครั้ง");
  });
});

describe("OFFLINE_BANNER_COPY", () => {
  it("describes an outage, not planned maintenance", () => {
    expect(OFFLINE_BANNER_COPY).not.toContain("ปิดปรับปรุง");
    expect(OFFLINE_BANNER_COPY).toContain("ยังดูประกาศได้");
  });
});

describe("notificationEmailErrorCopy", () => {
  it("maps validation, invalid state, code invalid, and code expired messages", () => {
    expect(notificationEmailErrorCopy("VALIDATION_FAILED")).toBe("รูปแบบอีเมลไม่ถูกต้อง");
    expect(notificationEmailErrorCopy("INVALID_STATE")).toBe(
      "อีเมลนี้ใช้รับการแจ้งเตือนหรือเป็นอีเมลบัญชี Google ของคุณอยู่แล้ว",
    );
    expect(notificationEmailErrorCopy("EMAIL_CODE_INVALID", { attemptsLeft: 4 })).toBe(
      "รหัสไม่ถูกต้อง ใช้รหัสจากอีเมลล่าสุด เหลืออีก 4 ครั้ง",
    );
    expect(notificationEmailErrorCopy("EMAIL_CODE_EXPIRED")).toBe(
      "รหัสหมดอายุหรือลองผิดเกินกำหนด ขอรหัสใหม่อีกครั้ง",
    );
  });

  it("distinguishes short resend cooldowns from daily rate limits", () => {
    expect(notificationEmailErrorCopy("RATE_LIMITED", { retryAfterSec: 42 })).toBe(
      "รอ 42 วินาทีแล้วลองใหม่",
    );
    expect(notificationEmailErrorCopy("RATE_LIMITED", { retryAfterSec: 60 })).toBe(
      "รอ 60 วินาทีแล้วลองใหม่",
    );
    expect(notificationEmailErrorCopy("RATE_LIMITED", { retryAfterSec: 61 })).toBe(
      "ขอรหัสครบ 5 ครั้งต่อวันแล้ว ลองใหม่ได้ใน 1 ชั่วโมง",
    );
    expect(notificationEmailErrorCopy("RATE_LIMITED", { retryAfterSec: 7200 })).toBe(
      "ขอรหัสครบ 5 ครั้งต่อวันแล้ว ลองใหม่ได้ใน 2 ชั่วโมง",
    );
  });

  it("reuses accountErrorCopy for policy, offline, and unknown errors", () => {
    expect(notificationEmailErrorCopy("POLICY_ACK_REQUIRED")).toBe(
      accountErrorCopy("POLICY_ACK_REQUIRED"),
    );
    expect(notificationEmailErrorCopy("OFFLINE")).toBe(accountErrorCopy("OFFLINE"));
    expect(notificationEmailErrorCopy("UNKNOWN")).toBe(accountErrorCopy("UNKNOWN"));
  });
});
