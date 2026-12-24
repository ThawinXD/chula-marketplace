import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  resetHeaderProfileTestState,
  setHeaderProfile,
  setUnreadNotifications,
} from "@/lib/header-profile";
import { NotificationBell } from "./notification-bell";

describe("NotificationBell", () => {
  beforeEach(() => {
    resetHeaderProfileTestState();
    vi.spyOn(document, "cookie", "get").mockReturnValue("");
  });

  afterEach(() => {
    cleanup();
    resetHeaderProfileTestState();
    vi.restoreAllMocks();
  });

  it("renders nothing when signed out", () => {
    const { container } = render(<NotificationBell />);
    expect(container.firstChild).toBeNull();
  });

  it("shows no badge when unread count is 0", () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    setHeaderProfile({ displayName: "ณัฐ", avatarUrl: null });
    setUnreadNotifications(0);

    render(<NotificationBell />);
    const link = screen.getByRole("link", { name: "การแจ้งเตือน" });
    expect(link.getAttribute("href")).toBe("/me/notifications");
    expect(link.textContent).toBe("");
  });

  it("shows exact count up to 9 and 9+ above 9 with accessible label", () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    setHeaderProfile({ displayName: "ณัฐ", avatarUrl: null });
    setUnreadNotifications(9);

    render(<NotificationBell />);
    const linkNine = screen.getByRole("link", { name: "การแจ้งเตือน ยังไม่ได้อ่าน 9 รายการ" });
    expect(linkNine.textContent).toBe("9");

    act(() => {
      setUnreadNotifications(10);
    });
    const linkTen = screen.getByRole("link", { name: "การแจ้งเตือน ยังไม่ได้อ่าน 10 รายการ" });
    expect(linkTen.textContent).toBe("9+");
  });
});
