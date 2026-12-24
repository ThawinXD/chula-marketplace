import type { NotificationItem } from "@chula-marketplace/shared";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const {
  refreshMock,
  markNotificationsReadActionMock,
  clearHeaderProfileMock,
  setUnreadNotificationsMock,
} = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  markNotificationsReadActionMock: vi.fn(),
  clearHeaderProfileMock: vi.fn(),
  setUnreadNotificationsMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: refreshMock, replace: vi.fn() }),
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
vi.mock("@/lib/header-profile", () => ({
  clearHeaderProfile: clearHeaderProfileMock,
  setUnreadNotifications: setUnreadNotificationsMock,
}));

import { NotificationPopover } from "./notification-popover";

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

function okResponse(payload: unknown): Response {
  return new Response(JSON.stringify(payload), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

describe("NotificationPopover", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    refreshMock.mockReset();
    markNotificationsReadActionMock.mockReset();
    clearHeaderProfileMock.mockReset();
    setUnreadNotificationsMock.mockReset();
    markNotificationsReadActionMock.mockResolvedValue({ ok: true, unread: 0 });
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("shows the placeholder, then the notices, and marks the unread ones", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn().mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<NotificationPopover id="notif-popover" onClose={vi.fn()} />);

    expect(screen.getByRole("status").textContent).toContain("กำลังโหลดการแจ้งเตือน");
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/me/notifications",
      expect.objectContaining({ cache: "no-store" }),
    );

    await act(async () => {
      resolveFetch(okResponse({ notifications: [notice], nowIso: NOW_ISO }));
    });

    expect(await screen.findByText("ประกาศหมดอายุแล้ว")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(markNotificationsReadActionMock).toHaveBeenCalledWith([notice.id]);
    expect(screen.getByText("ยังไม่ได้อ่าน")).toBeTruthy();
  });

  it("links to the email settings and the full page, and closes on any link", async () => {
    const onClose = vi.fn();
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse({ notifications: [notice], nowIso: NOW_ISO })) as unknown as typeof fetch;

    render(<NotificationPopover id="notif-popover" onClose={onClose} />);

    const emailLink = screen.getByRole("link", { name: "ตั้งค่าอีเมล" });
    const seeAllLink = screen.getByRole("link", { name: "ดูทั้งหมด" });
    expect(emailLink.getAttribute("href")).toBe("/me/notifications?tab=email");
    expect(seeAllLink.getAttribute("href")).toBe("/me/notifications");

    const noticeLink = await screen.findByRole("link", { name: /ประกาศหมดอายุแล้ว/ });

    fireEvent.click(emailLink);
    fireEvent.click(seeAllLink);
    fireEvent.click(noticeLink);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("shows the empty message", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(okResponse({ notifications: [], nowIso: NOW_ISO })) as unknown as typeof fetch;

    render(<NotificationPopover id="notif-popover" onClose={vi.fn()} />);

    expect(await screen.findByText("ยังไม่มีการแจ้งเตือน")).toBeTruthy();
  });

  it.each(["503 answer", "rejected fetch", "200 without a notifications array"] as const)(
    "shows the error on %s, and ลองใหม่ loads again",
    async (kind) => {
      const fetchMock = vi.fn();
      if (kind === "503 answer") {
        fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
      } else if (kind === "rejected fetch") {
        fetchMock.mockRejectedValueOnce(new Error("offline"));
      } else {
        fetchMock.mockResolvedValueOnce(okResponse({ nowIso: NOW_ISO }));
      }
      fetchMock.mockResolvedValueOnce(okResponse({ notifications: [notice], nowIso: NOW_ISO }));
      globalThis.fetch = fetchMock as unknown as typeof fetch;

      render(<NotificationPopover id="notif-popover" onClose={vi.fn()} />);

      expect(await screen.findByText("โหลดการแจ้งเตือนไม่ได้")).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));

      expect(await screen.findByText("ประกาศหมดอายุแล้ว")).toBeTruthy();
      expect(fetchMock).toHaveBeenCalledTimes(2);
    },
  );

  it("signs the header out on 401", async () => {
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 401 })) as unknown as typeof fetch;

    render(<NotificationPopover id="notif-popover" onClose={vi.fn()} />);

    await waitFor(() => {
      expect(clearHeaderProfileMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByText("โหลดการแจ้งเตือนไม่ได้")).toBeNull();
  });

  it("drops an answer that arrives after closing", async () => {
    let resolveFetch!: (res: Response) => void;
    const fetchMock = vi.fn().mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const { unmount } = render(<NotificationPopover id="notif-popover" onClose={vi.fn()} />);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    unmount();
    expect(fetchMock.mock.calls[0]![1].signal.aborted).toBe(true);

    await act(async () => {
      resolveFetch(okResponse({ notifications: [notice], nowIso: NOW_ISO }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(markNotificationsReadActionMock).not.toHaveBeenCalled();
  });
});
