import type { NotificationItem } from "@chula-marketplace/shared";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  resetHeaderProfileTestState,
  setHeaderProfile,
  setUnreadNotifications,
} from "@/lib/header-profile";

const { markNotificationsReadActionMock } = vi.hoisted(() => ({
  markNotificationsReadActionMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/app/me/notifications/actions", () => ({
  markNotificationsReadAction: markNotificationsReadActionMock,
}));

import { NotificationBell } from "./notification-bell";

const NOW_ISO = "2026-12-24T12:00:00.000Z";

const notice: NotificationItem = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "LISTING_EXPIRED",
  itemId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  itemTitle: "หนังสือแคลคูลัส 1 พร้อมเฉลย",
  itemPhase: "GRACE",
  renewUntil: "2026-12-27T07:30:00.000Z",
  removalReason: null,
  createdAt: "2026-12-24T10:00:00.000Z",
  read: false,
};

function setupSignedIn(unread: number) {
  vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
  setHeaderProfile({ displayName: "ณัฐ", avatarUrl: null });
  setUnreadNotifications(unread);
}

describe("NotificationBell", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetHeaderProfileTestState();
    markNotificationsReadActionMock.mockReset();
    markNotificationsReadActionMock.mockResolvedValue({ ok: true, unread: 0 });
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ notifications: [notice], nowIso: NOW_ISO }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;
    vi.spyOn(document, "cookie", "get").mockReturnValue("");
  });

  afterEach(() => {
    cleanup();
    resetHeaderProfileTestState();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("renders nothing when signed out", () => {
    const { container } = render(<NotificationBell />);
    expect(container.firstChild).toBeNull();
  });

  it("shows no badge when unread count is 0", () => {
    setupSignedIn(0);

    render(<NotificationBell />);
    const link = screen.getByRole("link", { name: "การแจ้งเตือน" });
    expect(link.getAttribute("href")).toBe("/me/notifications");
    expect(link.textContent).toBe("");
  });

  it("shows exact count up to 9 and 9+ above 9 with accessible label", () => {
    setupSignedIn(9);

    render(<NotificationBell />);
    const linkNine = screen.getByRole("link", { name: "การแจ้งเตือน ยังไม่ได้อ่าน 9 รายการ" });
    expect(linkNine.textContent).toBe("9");

    act(() => {
      setUnreadNotifications(10);
    });
    const linkTen = screen.getByRole("link", { name: "การแจ้งเตือน ยังไม่ได้อ่าน 10 รายการ" });
    expect(linkTen.textContent).toBe("9+");
  });

  it("offers a link on phones and a button on desktop with the same label and badge", () => {
    setupSignedIn(3);

    render(<NotificationBell />);
    const link = screen.getByRole("link", { name: "การแจ้งเตือน ยังไม่ได้อ่าน 3 รายการ" });
    const button = screen.getByRole("button", { name: "การแจ้งเตือน ยังไม่ได้อ่าน 3 รายการ" });

    expect(link.getAttribute("href")).toBe("/me/notifications");
    expect(link.className.split(/\s+/)).toContain("md:hidden");
    expect(link.textContent).toBe("3");

    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(button.className.split(/\s+/)).toContain("hidden");
    expect(button.className.split(/\s+/)).toContain("md:inline-flex");
    expect(button.textContent).toBe("3");
  });

  it("opens and closes with the button", async () => {
    setupSignedIn(0);

    render(<NotificationBell />);
    const button = screen.getByRole("button", { name: "การแจ้งเตือน" });
    expect(button.getAttribute("aria-expanded")).toBe("false");

    await act(async () => {
      fireEvent.click(button);
    });

    expect(button.getAttribute("aria-expanded")).toBe("true");
    const controlsId = button.getAttribute("aria-controls");
    expect(controlsId).toBeTruthy();
    expect(document.getElementById(controlsId!)?.tagName).toBe("SECTION");
    expect(await screen.findByText("ดูทั้งหมด")).toBeTruthy();

    fireEvent.click(button);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText("ดูทั้งหมด")).toBeNull();
  });

  it("closes on a click outside but not inside", async () => {
    setupSignedIn(0);

    render(<NotificationBell />);
    const button = screen.getByRole("button", { name: "การแจ้งเตือน" });
    await act(async () => {
      fireEvent.click(button);
    });

    const heading = screen.getByRole("heading", { name: "การแจ้งเตือน" });
    fireEvent.mouseDown(heading);
    expect(screen.getByText("ดูทั้งหมด")).toBeTruthy();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByText("ดูทั้งหมด")).toBeNull();
  });

  it("closes on Escape and returns focus to the button", async () => {
    setupSignedIn(0);

    render(<NotificationBell />);
    const button = screen.getByRole("button", { name: "การแจ้งเตือน" });
    await act(async () => {
      fireEvent.click(button);
    });

    const emailLink = await screen.findByRole("link", { name: "ตั้งค่าอีเมล" });
    emailLink.focus();
    expect(document.activeElement).toBe(emailLink);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByText("ดูทั้งหมด")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("closes when focus moves out, without taking it back", async () => {
    setupSignedIn(0);

    render(
      <div>
        <NotificationBell />
        <button type="button">ข้างนอก</button>
      </div>,
    );
    const bellButton = screen.getByRole("button", { name: "การแจ้งเตือน" });
    const outsideButton = screen.getByRole("button", { name: "ข้างนอก" });

    await act(async () => {
      fireEvent.click(bellButton);
    });

    const emailLink = await screen.findByRole("link", { name: "ตั้งค่าอีเมล" });
    emailLink.focus();

    fireEvent.blur(emailLink, { relatedTarget: outsideButton });
    outsideButton.focus();

    expect(screen.queryByText("ดูทั้งหมด")).toBeNull();
    expect(document.activeElement).toBe(outsideButton);
  });

  it("is closed when a hidden page is shown again", async () => {
    setupSignedIn(0);

    const { rerender } = render(
      <Activity mode="visible">
        <NotificationBell />
      </Activity>,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "การแจ้งเตือน" }));
    });
    expect(await screen.findByText("ดูทั้งหมด")).toBeTruthy();

    rerender(
      <Activity mode="hidden">
        <NotificationBell />
      </Activity>,
    );
    rerender(
      <Activity mode="visible">
        <NotificationBell />
      </Activity>,
    );

    expect(
      screen.getByRole("button", { name: "การแจ้งเตือน" }).getAttribute("aria-expanded"),
    ).toBe("false");
    expect(screen.queryByText("ดูทั้งหมด")).toBeNull();
  });
});
