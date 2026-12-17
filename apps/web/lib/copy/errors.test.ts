import { customNameOf, LIMITS } from "@chula-marketplace/shared";
import { describe, expect, it } from "vitest";
import { customNameContactKind, customNameErrorCopy } from "./errors";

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
