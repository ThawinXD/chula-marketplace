import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { meFixture, metaFixture } from "./account-test-fixtures";
import { NotificationsClient } from "./notifications-client";

const { pushMock, showToastMock, updateEmailPreferencesActionMock } = vi.hoisted(() => ({
  pushMock: vi.fn(),
  showToastMock: vi.fn(),
  updateEmailPreferencesActionMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: showToastMock }),
}));
vi.mock("@/app/me/notifications/actions", () => ({
  updateEmailPreferencesAction: updateEmailPreferencesActionMock,
  requestNotificationEmailAction: vi.fn(),
  verifyNotificationEmailAction: vi.fn(),
  removeNotificationEmailAction: vi.fn(),
}));

describe("NotificationsClient", () => {
  beforeEach(() => {
    pushMock.mockReset();
    showToastMock.mockReset();
    updateEmailPreferencesActionMock.mockReset();
  });
  afterEach(cleanup);

  const expirySwitch = () => screen.getByRole("switch", { name: "อีเมลเตือนประกาศหมดอายุ" });
  const moderationSwitch = () => screen.getByRole("switch", { name: "อีเมลแจ้งผลการตรวจสอบประกาศ" });
  const AMBER_NOTE = /ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมล/;

  it("renders the intro, in-site note, both switches from me.emailPreferences with descriptions, and the footer", () => {
    render(
      <NotificationsClient
        me={meFixture({ emailPreferences: { expiryReminders: false, moderationNotices: true } })}
        meta={metaFixture()}
      />,
    );
    expect(screen.getByText("เลือกอีเมลที่ใช้รับการแจ้งเตือน และเรื่องที่อยากให้ส่ง")).toBeTruthy();
    expect(screen.getByText("การปิดอีเมลไม่มีผลกับการแจ้งเตือนในเว็บ")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "การแจ้งเตือนทางอีเมล" })).toBeTruthy();
    expect(screen.getByText("ส่งไปที่")).toBeTruthy();
    expect(screen.getByRole("button", { name: "เปลี่ยนอีเมล" })).toBeTruthy();
    expect(expirySwitch().getAttribute("aria-checked")).toBe("false");
    expect(moderationSwitch().getAttribute("aria-checked")).toBe("true");
    expect(expirySwitch().getAttribute("aria-describedby")).toBeTruthy();
    expect(moderationSwitch().getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("ส่งเมื่อประกาศหมดอายุ ต่ออายุได้อีก 3 วัน")).toBeTruthy();
    expect(
      screen.getByText("ส่งเมื่อประกาศถูกซ่อนเพื่อตรวจสอบ หรือถูกผู้ดูแลลบ พร้อมเหตุผล"),
    ).toBeTruthy();
    expect(screen.getByText("อีเมลต้อนรับส่งครั้งเดียวตอนสร้างบัญชี เราไม่ส่งอีเมลโฆษณา")).toBeTruthy();
    expect(screen.queryByText(AMBER_NOTE)).toBeNull();
  });

  it("hides the notification email card when me.notificationEmail is missing (older API) while keeping switches", () => {
    const me = meFixture();
    delete (me as Partial<typeof me>).notificationEmail;
    render(<NotificationsClient me={me} meta={metaFixture()} />);
    expect(screen.queryByText("ส่งไปที่")).toBeNull();
    expect(screen.queryByRole("button", { name: "เปลี่ยนอีเมล" })).toBeNull();
    expect(expirySwitch().getAttribute("aria-checked")).toBe("true");
    expect(moderationSwitch().getAttribute("aria-checked")).toBe("true");
  });

  it("treats missing preferences (older API) as on", () => {
    const me = meFixture();
    delete (me as Partial<typeof me>).emailPreferences;
    render(<NotificationsClient me={me} meta={metaFixture()} />);
    expect(expirySwitch().getAttribute("aria-checked")).toBe("true");
    expect(moderationSwitch().getAttribute("aria-checked")).toBe("true");
  });

  it("toggles optimistically and sends only the changed preference", async () => {
    updateEmailPreferencesActionMock.mockResolvedValue({
      ok: true,
      emailPreferences: { expiryReminders: true, moderationNotices: false },
    });
    render(<NotificationsClient me={meFixture()} meta={metaFixture()} />);

    await act(async () => {
      fireEvent.click(moderationSwitch());
    });
    expect(updateEmailPreferencesActionMock).toHaveBeenCalledWith({ moderationNotices: false });
    expect(moderationSwitch().getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText(AMBER_NOTE)).toBeTruthy();
    expect(showToastMock).not.toHaveBeenCalled();
  });

  it("flips back and shows a toast when saving fails", async () => {
    let resolve!: (v: unknown) => void;
    updateEmailPreferencesActionMock.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<NotificationsClient me={meFixture()} meta={metaFixture()} />);

    fireEvent.click(expirySwitch());
    expect(expirySwitch().getAttribute("aria-checked")).toBe("false");
    expect(updateEmailPreferencesActionMock).toHaveBeenCalledWith({ expiryReminders: false });

    await act(async () => {
      resolve({ ok: false, code: "OFFLINE" });
    });
    expect(expirySwitch().getAttribute("aria-checked")).toBe("true");
    expect(showToastMock).toHaveBeenCalledWith(
      "บันทึกการตั้งค่าอีเมลไม่ได้ชั่วคราว ลองใหม่ภายหลัง",
      { tone: "alert" },
    );
  });

  it("shows the amber note when moderation emails start off", () => {
    render(
      <NotificationsClient
        me={meFixture({ emailPreferences: { expiryReminders: true, moderationNotices: false } })}
        meta={metaFixture()}
      />,
    );
    expect(screen.getByText(AMBER_NOTE).textContent).toBe(
      "ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมลว่าประกาศถูกซ่อนหรือถูกลบเพราะอะไร ดูได้ที่หน้าประกาศของฉัน",
    );
  });

  it("redirects to login with next=/me/notifications?tab=email when unauthenticated", async () => {
    updateEmailPreferencesActionMock.mockResolvedValue({ ok: false, code: "UNAUTHENTICATED" });
    render(<NotificationsClient me={meFixture()} meta={metaFixture()} />);

    await act(async () => {
      fireEvent.click(expirySwitch());
    });

    expect(pushMock).toHaveBeenCalledWith("/login?next=%2Fme%2Fnotifications%3Ftab%3Demail");
  });
});
