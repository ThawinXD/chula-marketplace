import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { GoogleSignInButton } from "./google-sign-in-button";

describe("GoogleSignInButton", () => {
  afterEach(() => {
    cleanup();
  });

  it("is a pill-shaped link with the default label", () => {
    render(<GoogleSignInButton href="/api/auth/google/start?next=%2F" />);

    const link = screen.getByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" });
    expect(link.getAttribute("href")).toBe("/api/auth/google/start?next=%2F");
    expect(link.className).toContain("rounded-full");
  });

  it("uses a custom label", () => {
    render(<GoogleSignInButton href="/x" label="เลือกบัญชีอื่น" />);
    expect(screen.getByRole("link", { name: "เลือกบัญชีอื่น" })).toBeTruthy();
  });

  it("renders no link when disabled", () => {
    render(<GoogleSignInButton href="/x" disabled />);

    expect(screen.queryByRole("link")).toBeNull();
    const label = screen.getByText("ลงชื่อเข้าใช้ด้วย Google");
    expect(label.parentElement!.getAttribute("aria-disabled")).toBe("true");
  });
});
