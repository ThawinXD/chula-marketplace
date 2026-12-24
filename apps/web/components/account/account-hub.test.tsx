import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountHub } from "./account-hub";
import { meFixture } from "./account-test-fixtures";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

describe("AccountHub", () => {
  afterEach(cleanup);

  it("shows the verified status as a badge and the edit link outlined in pink", () => {
    render(<AccountHub me={meFixture()} sessionCount={3} />);
    const badge = screen.getByText("นิสิตจุฬาฯ ยืนยันแล้ว");
    expect(badge.className).toContain("bg-primary-soft");
    const edit = screen.getByRole("link", { name: "แก้ไข" });
    expect(edit.getAttribute("href")).toBe("/me/profile");
    expect(edit.className).toContain("border-border");
    expect(edit.className).toContain("text-primary");
  });

  it("titles the page บัญชี and keeps the listing, device and download counts", () => {
    render(<AccountHub me={meFixture()} sessionCount={3} />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("บัญชี");
    expect(screen.getByRole("link", { name: /ประกาศของฉัน/ }).textContent).toContain("3/5");
    expect(screen.getByRole("link", { name: /อุปกรณ์ที่เข้าสู่ระบบ/ }).textContent).toContain(
      "3 อุปกรณ์",
    );
    expect(screen.getByRole("link", { name: /ดาวน์โหลดข้อมูลของฉัน/ }).textContent).toContain(
      "JSON",
    );
  });

  it("places การแจ้งเตือน linking to /me/notifications between ประกาศของฉัน and อุปกรณ์ที่เข้าสู่ระบบ", () => {
    render(<AccountHub me={meFixture()} sessionCount={3} />);
    const links = screen.getAllByRole("link");
    const listingsIndex = links.findIndex((el) => el.getAttribute("href") === "/me/listings");
    const notificationsIndex = links.findIndex(
      (el) => el.getAttribute("href") === "/me/notifications",
    );
    const sessionsIndex = links.findIndex((el) => el.getAttribute("href") === "/me/sessions");

    expect(notificationsIndex).toBeGreaterThan(-1);
    expect(links[notificationsIndex]?.textContent).toContain("การแจ้งเตือน");
    expect(notificationsIndex).toBeGreaterThan(listingsIndex);
    expect(notificationsIndex).toBeLessThan(sessionsIndex);
  });
});
