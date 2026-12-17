import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { meFixture, metaFixture } from "./account-test-fixtures";
import { PrivacyClient } from "./privacy-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/app/me/privacy/actions", () => ({ deleteAccountAction: vi.fn() }));

describe("PrivacyClient", () => {
  afterEach(cleanup);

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
});
