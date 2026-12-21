import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetOverlayStackForTest } from "@/components/ui/dialog";
import { meFixture, metaFixture } from "./account-test-fixtures";
import { PrivacyClient } from "./privacy-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
const { showToastMock, updateEmailPreferencesActionMock } = vi.hoisted(() => ({
  showToastMock: vi.fn(),
  updateEmailPreferencesActionMock: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: showToastMock }),
}));
vi.mock("@/app/me/privacy/actions", () => ({
  deleteAccountAction: vi.fn(),
  updateEmailPreferencesAction: updateEmailPreferencesActionMock,
}));

describe("PrivacyClient", () => {
  afterEach(() => {
    cleanup();
    resetOverlayStackForTest();
  });

  it("shows the download button without an icon and the downloads-left line", () => {
    render(
      <PrivacyClient
        me={meFixture({ dataExport: { left: 2, max: 3, retryAfterSec: null } })}
        meta={metaFixture()}
      />,
    );
    const download = screen.getByRole("button", { name: "ดาวน์โหลด JSON" });
    expect(download.querySelector("svg")).toBeNull();
    expect(screen.getByText("วันนี้ดาวน์โหลดได้อีก 2 ครั้ง")).toBeTruthy();
    expect(screen.getByText(/คุณรับทราบฉบับ/).textContent).toBe("คุณรับทราบฉบับ 4 ธ.ค. 2569 แล้ว");
  });

  it("opens the delete confirmation without a close button and keeps the typed confirmation", () => {
    render(<PrivacyClient me={meFixture()} meta={metaFixture()} initialDeleteOpen />);
    const dialog = screen.getByRole("dialog", { name: "ลบบัญชีถาวร?" });
    expect(screen.queryByRole("button", { name: "ปิด" })).toBeNull();
    expect(screen.getByLabelText("พิมพ์ DELETE MY ACCOUNT เพื่อยืนยัน")).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "ลบบัญชีถาวร" });
    expect((confirm as HTMLButtonElement).disabled).toBe(true);
    expect(dialog.textContent).toContain("สิ่งที่ต้องเก็บไว้ตามกฎหมาย");
  });

  it("closes nested reauth Sheet first on Escape and preserves body scroll lock until delete modal closes", () => {
    render(<PrivacyClient me={meFixture()} meta={metaFixture()} reauthMismatch />);

    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByRole("dialog", { name: "ลบบัญชีถาวร?" })).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "เข้าสู่ระบบอีกครั้งเพื่อยืนยัน" })).toBeTruthy();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "เข้าสู่ระบบอีกครั้งเพื่อยืนยัน" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "ลบบัญชีถาวร?" })).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "ลบบัญชีถาวร?" })).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });
});

describe("PrivacyClient email notifications", () => {
  beforeEach(() => {
    showToastMock.mockReset();
    updateEmailPreferencesActionMock.mockReset();
  });
  afterEach(cleanup);

  const expirySwitch = () => screen.getByRole("switch", { name: "อีเมลเตือนประกาศหมดอายุ" });
  const moderationSwitch = () => screen.getByRole("switch", { name: "อีเมลแจ้งผลการตรวจสอบประกาศ" });
  const AMBER_NOTE = /ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมล/;

  it("renders both switches from me.emailPreferences with descriptions and the footer", () => {
    render(
      <PrivacyClient
        me={meFixture({ emailPreferences: { expiryReminders: false, moderationNotices: true } })}
        meta={metaFixture()}
      />,
    );
    expect(screen.getByRole("heading", { name: "การแจ้งเตือนทางอีเมล" })).toBeTruthy();
    expect(expirySwitch().getAttribute("aria-checked")).toBe("false");
    expect(moderationSwitch().getAttribute("aria-checked")).toBe("true");
    expect(expirySwitch().getAttribute("aria-describedby")).toBeTruthy();
    expect(screen.getByText("ส่งเมื่อประกาศหมดอายุ ต่ออายุได้อีก 3 วัน")).toBeTruthy();
    expect(screen.getByText("อีเมลต้อนรับส่งครั้งเดียวตอนสร้างบัญชี เราไม่ส่งอีเมลโฆษณา")).toBeTruthy();
    expect(screen.queryByText(AMBER_NOTE)).toBeNull();
  });

  it("treats missing preferences (older API) as on", () => {
    const me = meFixture();
    delete (me as Partial<typeof me>).emailPreferences;
    render(<PrivacyClient me={me} meta={metaFixture()} />);
    expect(expirySwitch().getAttribute("aria-checked")).toBe("true");
    expect(moderationSwitch().getAttribute("aria-checked")).toBe("true");
  });

  it("toggles optimistically and sends only the changed preference", async () => {
    updateEmailPreferencesActionMock.mockResolvedValue({
      ok: true,
      emailPreferences: { expiryReminders: true, moderationNotices: false },
    });
    render(<PrivacyClient me={meFixture()} meta={metaFixture()} />);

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
    render(<PrivacyClient me={meFixture()} meta={metaFixture()} />);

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
      <PrivacyClient
        me={meFixture({ emailPreferences: { expiryReminders: true, moderationNotices: false } })}
        meta={metaFixture()}
      />,
    );
    expect(screen.getByText(AMBER_NOTE).textContent).toBe(
      "ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมลว่าประกาศถูกซ่อนหรือถูกลบเพราะอะไร ดูได้ที่หน้าประกาศของฉัน",
    );
  });

  it("defers URL.revokeObjectURL after data export click so Safari/Firefox do not abort downloads", async () => {
    vi.useFakeTimers();
    const originalFetch = globalThis.fetch;
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    try {
      const createSpy = vi.fn(() => "blob:export-1");
      const revokeSpy = vi.fn();
      URL.createObjectURL = createSpy;
      URL.revokeObjectURL = revokeSpy;
      globalThis.fetch = vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: {
            "Content-Type": "application/json",
            "Content-Disposition": 'attachment; filename="export.json"',
          },
        }),
      ) as unknown as typeof fetch;

      render(<PrivacyClient me={meFixture()} meta={metaFixture()} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "ดาวน์โหลด JSON" }));
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(revokeSpy).not.toHaveBeenCalled();

      act(() => {
        vi.advanceTimersByTime(1000);
      });
      expect(revokeSpy).toHaveBeenCalledWith("blob:export-1");
    } finally {
      vi.useRealTimers();
      globalThis.fetch = originalFetch;
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  });
});
