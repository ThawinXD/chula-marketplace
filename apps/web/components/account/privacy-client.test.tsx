import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resetOverlayStackForTest } from "@/components/ui/dialog";
import { meFixture, metaFixture } from "./account-test-fixtures";
import { PrivacyClient } from "./privacy-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
const { showToastMock } = vi.hoisted(() => ({
  showToastMock: vi.fn(),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: showToastMock }),
}));
vi.mock("@/app/me/privacy/actions", () => ({
  deleteAccountAction: vi.fn(),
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
    expect(screen.getByText("ดาวน์โหลดข้อมูลของคุณ ดูข้อกำหนด หรือลบบัญชี")).toBeTruthy();
    expect(screen.queryByText("การแจ้งเตือนทางอีเมล")).toBeNull();
    expect(screen.queryAllByRole("switch")).toHaveLength(0);
    const download = screen.getByRole("button", { name: "ดาวน์โหลด JSON" });
    expect(download.querySelector("svg")).toBeNull();
    expect(screen.getByText("วันนี้ดาวน์โหลดได้อีก 2 ครั้ง")).toBeTruthy();
    expect(screen.getByText(/คุณรับทราบฉบับ/).textContent).toBe("คุณรับทราบฉบับ 28 ธ.ค. 2569 แล้ว");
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
