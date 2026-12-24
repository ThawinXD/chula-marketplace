import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountShell } from "./account-nav";

let currentPathname = "/me/notifications";

vi.mock("next/navigation", () => ({
  usePathname: () => currentPathname,
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/marketplace-shell", () => ({
  MarketplaceShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock("@/components/layout/app-bar", () => ({
  AppBar: () => null,
}));
vi.mock("@/components/layout/banner-placement", () => ({
  MobileBannerSlot: () => null,
}));

describe("AccountShell navigation", () => {
  afterEach(cleanup);

  it("lists account menu links in order with การแจ้งเตือน between ประกาศของฉัน and อุปกรณ์ที่เข้าสู่ระบบ", () => {
    currentPathname = "/me/notifications";
    render(
      <AccountShell appBarTitle="การแจ้งเตือน" appBarBackHref="/me">
        <div>content</div>
      </AccountShell>,
    );

    const nav = screen.getByRole("navigation", { name: "เมนูบัญชี" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["โปรไฟล์", "/me/profile"],
      ["ประกาศของฉัน", "/me/listings"],
      ["การแจ้งเตือน", "/me/notifications"],
      ["อุปกรณ์ที่เข้าสู่ระบบ", "/me/sessions"],
      ["ข้อมูลและความเป็นส่วนตัว", "/me/privacy"],
    ]);

    expect(
      within(nav).getByRole("link", { name: "การแจ้งเตือน" }).getAttribute("aria-current"),
    ).toBe("page");

    const breadcrumb = screen.getByRole("navigation", { name: "ตำแหน่งหน้า" });
    expect(breadcrumb.textContent).toContain("บัญชี");
    expect(breadcrumb.textContent).toContain("การแจ้งเตือน");
  });
});
