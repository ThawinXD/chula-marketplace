import type { NotificationItem } from "@chula-marketplace/shared";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationList, NotificationListError } from "./notification-list";

const { refreshMock, markNotificationsReadActionMock, setUnreadNotificationsMock } = vi.hoisted(() => ({
  refreshMock: vi.fn(),
  markNotificationsReadActionMock: vi.fn(),
  setUnreadNotificationsMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: refreshMock, replace: vi.fn() }),
}));
vi.mock("@/app/me/notifications/actions", () => ({
  markNotificationsReadAction: markNotificationsReadActionMock,
}));
vi.mock("@/lib/header-profile", () => ({
  setUnreadNotifications: setUnreadNotificationsMock,
}));

const NOW_ISO = "2026-12-24T12:00:00.000Z";

function item(overrides: Partial<NotificationItem> = {}): NotificationItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    kind: "LISTING_EXPIRED",
    itemId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    itemTitle: "หนังสือแคลคูลัส 1 พร้อมเฉลย",
    itemPhase: "GRACE",
    renewUntil: "2026-12-27T07:30:00.000Z",
    removalReason: null,
    createdAt: "2026-12-24T10:00:00.000Z",
    read: false,
    ...overrides,
  };
}

describe("NotificationList", () => {
  beforeEach(() => {
    refreshMock.mockReset();
    markNotificationsReadActionMock.mockReset();
    setUnreadNotificationsMock.mockReset();
    markNotificationsReadActionMock.mockResolvedValue({ ok: true, unread: 0 });
  });

  afterEach(cleanup);

  it("shows the empty state and does not call markNotificationsReadAction", () => {
    render(<NotificationList notifications={[]} nowIso={NOW_ISO} />);

    expect(screen.getByText("ยังไม่มีการแจ้งเตือน")).toBeTruthy();
    expect(screen.getByText("เมื่อประกาศของคุณหมดอายุหรือถูกตรวจสอบ จะแสดงที่นี่")).toBeTruthy();
    expect(markNotificationsReadActionMock).not.toHaveBeenCalled();
  });

  it("renders rows as links, marks only unread IDs once, and keeps the unread indicator until reload", async () => {
    const unread = item({
      id: "11111111-1111-4111-8111-111111111111",
      kind: "LISTING_EXPIRED",
      itemTitle: "หนังสือแคลคูลัส 1",
      itemPhase: "GRACE",
      read: false,
    });
    const alreadyRead = item({
      id: "22222222-2222-4222-8222-222222222222",
      kind: "LISTING_REMOVED",
      itemTitle: "อาหารเสริมลดน้ำหนัก",
      itemPhase: "ENDED",
      renewUntil: null,
      removalReason: "PROHIBITED_ITEM",
      createdAt: "2026-12-18T12:00:00.000Z",
      read: true,
    });

    await act(async () => {
      render(<NotificationList notifications={[unread, alreadyRead]} nowIso={NOW_ISO} />);
    });

    expect(markNotificationsReadActionMock).toHaveBeenCalledTimes(1);
    expect(markNotificationsReadActionMock).toHaveBeenCalledWith([unread.id]);
    expect(setUnreadNotificationsMock).toHaveBeenCalledWith(0);

    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]!.getAttribute("href")).toBe("/me/listings?tab=expired");
    expect(within(links[0]!).getByText("ประกาศหมดอายุแล้ว")).toBeTruthy();
    expect(within(links[0]!).getByText("หนังสือแคลคูลัส 1")).toBeTruthy();
    expect(within(links[0]!).getByText("2 ชม.")).toBeTruthy();
    expect(within(links[0]!).getByText("ยังไม่ได้อ่าน")).toBeTruthy();
    expect(within(links[0]!).getByText("ประกาศหมดอายุแล้ว").className).toContain("font-medium");

    expect(links[1]!.getAttribute("href")).toBe("/me/listings?tab=ended");
    expect(within(links[1]!).getByText("ประกาศถูกลบโดยผู้ดูแล")).toBeTruthy();
    expect(within(links[1]!).getByText("เหตุผล: สินค้าต้องห้าม")).toBeTruthy();
    expect(within(links[1]!).getByText("6 วัน")).toBeTruthy();
    expect(within(links[1]!).queryByText("ยังไม่ได้อ่าน")).toBeNull();
  });

  it("does not call markNotificationsReadAction when all notifications are already read", async () => {
    await act(async () => {
      render(<NotificationList notifications={[item({ read: true })]} nowIso={NOW_ISO} />);
    });

    expect(markNotificationsReadActionMock).not.toHaveBeenCalled();
  });

  it("shows no error when markNotificationsReadAction returns { ok: false } or rejects", async () => {
    markNotificationsReadActionMock.mockResolvedValueOnce({ ok: false });
    const { unmount } = render(<NotificationList notifications={[item()]} nowIso={NOW_ISO} />);
    await act(async () => {});
    expect(screen.queryByRole("alert")).toBeNull();
    expect(setUnreadNotificationsMock).not.toHaveBeenCalled();
    unmount();

    markNotificationsReadActionMock.mockRejectedValueOnce(new Error("network down"));
    render(<NotificationList notifications={[item({ id: "33333333-3333-4333-8333-333333333333" })]} nowIso={NOW_ISO} />);
    await act(async () => {});
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("tries again after a failed mark-as-read when the list is refreshed", async () => {
    const notice = item();
    markNotificationsReadActionMock
      .mockResolvedValueOnce({ ok: false })
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({ ok: true, unread: 0 });

    const { rerender } = render(<NotificationList notifications={[notice]} nowIso={NOW_ISO} />);
    await act(async () => {});
    rerender(<NotificationList notifications={[{ ...notice }]} nowIso={NOW_ISO} />);
    await act(async () => {});
    expect(setUnreadNotificationsMock).not.toHaveBeenCalled();

    rerender(<NotificationList notifications={[{ ...notice }]} nowIso={NOW_ISO} />);
    await act(async () => {});
    expect(markNotificationsReadActionMock).toHaveBeenCalledTimes(3);
    expect(markNotificationsReadActionMock).toHaveBeenLastCalledWith([notice.id]);
    expect(setUnreadNotificationsMock).toHaveBeenCalledWith(0);

    // Marked now, so another refresh sends nothing.
    rerender(<NotificationList notifications={[{ ...notice }]} nowIso={NOW_ISO} />);
    await act(async () => {});
    expect(markNotificationsReadActionMock).toHaveBeenCalledTimes(3);
  });

  it("shows and marks a new unread notice that arrives via updated props", async () => {
    const first = item({ id: "11111111-1111-4111-8111-111111111111", itemTitle: "รายการแรก", read: false });
    const second = item({
      id: "22222222-2222-4222-8222-222222222222",
      kind: "LISTING_RESTORED",
      itemTitle: "รายการใหม่",
      itemPhase: "LIVE",
      renewUntil: null,
      read: false,
    });

    const { rerender } = render(<NotificationList notifications={[first]} nowIso={NOW_ISO} />);
    await act(async () => {});
    expect(markNotificationsReadActionMock).toHaveBeenCalledTimes(1);
    expect(markNotificationsReadActionMock).toHaveBeenLastCalledWith([first.id]);

    rerender(<NotificationList notifications={[second, first]} nowIso={NOW_ISO} />);
    await act(async () => {});
    expect(screen.getByText("รายการใหม่")).toBeTruthy();
    expect(markNotificationsReadActionMock).toHaveBeenCalledTimes(2);
    expect(markNotificationsReadActionMock).toHaveBeenLastCalledWith([second.id]);
  });

  it("renders NotificationListError and refreshes when retry is clicked", () => {
    render(<NotificationListError />);

    expect(screen.getByText("โหลดการแจ้งเตือนไม่ได้")).toBeTruthy();
    expect(screen.getByText("ลองใหม่อีกครั้ง")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(refreshMock).toHaveBeenCalledTimes(1);
  });

  it("drops the frame when framed is false", async () => {
    const { rerender } = render(
      <NotificationList notifications={[item({ read: true })]} nowIso={NOW_ISO} />,
    );
    const framedClass = screen.getByRole("list").className;
    expect(framedClass).toContain("rounded-[16px]");
    expect(framedClass).toContain("border-border bg-surface");

    rerender(
      <NotificationList
        notifications={[item({ read: true })]}
        nowIso={NOW_ISO}
        framed={false}
      />,
    );
    const unframedClass = screen.getByRole("list").className;
    expect(unframedClass).not.toContain("rounded-[16px]");
    expect(unframedClass).not.toContain("border-border bg-surface");
  });

  it("calls onNavigate when a notice is clicked", () => {
    const onNavigate = vi.fn();
    render(
      <NotificationList
        notifications={[item({ read: true })]}
        nowIso={NOW_ISO}
        onNavigate={onNavigate}
      />,
    );

    fireEvent.click(screen.getByRole("link"));
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it("calls onRetry instead of refreshing when given", () => {
    const onRetry = vi.fn();
    render(<NotificationListError onRetry={onRetry} />);

    fireEvent.click(screen.getByRole("button", { name: "ลองใหม่" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(refreshMock).not.toHaveBeenCalled();
  });
});
