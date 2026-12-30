import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POLICY_CHANGES_BY_VERSION } from "@/content/policy-changes";
import { OFFLINE_BANNER_COPY } from "@/lib/copy/errors";

const acknowledgeMock = vi.fn();

vi.mock("@/app/welcome/actions", () => ({
  acknowledgePoliciesAction: (...args: unknown[]) => acknowledgeMock(...args),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

import { StatusProvider } from "@/components/layout/status-provider";
import { WelcomeForm } from "./welcome-form";

describe("WelcomeForm", () => {
  beforeEach(() => {
    acknowledgeMock.mockReset();
    acknowledgeMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    cleanup();
  });

  it("renders onboarding summary items, two mandatory checkboxes, and requires both before submit", async () => {
    const user = userEvent.setup();

    render(
      <WelcomeForm
        isPolicyUpdate={false}
        nextPath="/sell"
        policyDateLabel="4 ธ.ค. 2569"
        changes={POLICY_CHANGES_BY_VERSION["2026-12-28"]!.changes}
      />,
    );

    expect(screen.getByRole("heading", { name: "ยินดีต้อนรับสู่ตลาดหอ" })).toBeTruthy();
    expect(screen.getByText("ซื้อขายกันเองนอกแพลตฟอร์ม")).toBeTruthy();
    expect(screen.getByText("ประกาศแสดง 14 วัน")).toBeTruthy();
    expect(
      screen.getByText(
        "การกดรับทราบเป็นการยืนยันว่าคุณได้รับแจ้งข้อมูลแล้ว ไม่ใช่การให้ความยินยอม",
      ),
    ).toBeTruthy();

    const tosCheckbox = screen.getByLabelText(/ข้อกำหนดการใช้งาน/) as HTMLInputElement;
    const privacyCheckbox = screen.getByLabelText(/ประกาศความเป็นส่วนตัว/) as HTMLInputElement;
    const submitBtn = screen.getByRole("button", { name: "รับทราบและเริ่มใช้งาน" });

    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);

    await user.click(tosCheckbox);
    expect(tosCheckbox.checked).toBe(true);
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);

    await user.click(privacyCheckbox);
    expect(privacyCheckbox.checked).toBe(true);
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);

    await user.click(submitBtn);

    await waitFor(() => {
      expect(acknowledgeMock).toHaveBeenCalledWith("/sell", true);
    });

    expect(screen.getAllByRole("button", { name: "ออกจากระบบ" }).length).toBeGreaterThanOrEqual(1);
  });

  it("renders policy-update variant with changes summary, full-doc links, and action error feedback", async () => {
    const user = userEvent.setup();
    acknowledgeMock.mockResolvedValue({ ok: false, error: "ไม่สามารถบันทึกการรับทราบได้ ลองใหม่อีกครั้ง" });

    render(
      <WelcomeForm
        isPolicyUpdate={true}
        nextPath="/"
        policyDateLabel="4 ธ.ค. 2569"
        changes={[
          {
            title: "จำนวนประกาศสูงสุดแสดงในหน้าลงขาย",
            description: "ถ้าเราลดจำนวนนี้ ประกาศที่แสดงอยู่แล้วจะไม่ถูกปิด",
            icon: "grid",
            tone: "success",
          },
          {
            title: "บันทึกช่องทางติดต่อไว้ในบัญชีได้",
            description: "ไม่บังคับ เห็นเฉพาะคุณ และลบได้ทุกเมื่อ",
            icon: "message",
            tone: "info",
          },
        ]}
      />,
    );

    expect(screen.getByRole("heading", { name: "ข้อกำหนดมีการเปลี่ยนแปลง" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "สิ่งที่เปลี่ยน" })).toBeTruthy();
    expect(screen.getByText("จำนวนประกาศสูงสุดแสดงในหน้าลงขาย")).toBeTruthy();
    expect(screen.getByText(/อ่านฉบับเต็ม/)).toBeTruthy();

    const submitBtn = screen.getByRole("button", { name: "รับทราบและใช้งานต่อ" });
    expect((submitBtn as HTMLButtonElement).disabled).toBe(true);

    await user.click(screen.getByLabelText(/ข้อกำหนดการใช้งาน/));
    await user.click(screen.getByLabelText(/ประกาศความเป็นส่วนตัว/));
    expect((submitBtn as HTMLButtonElement).disabled).toBe(false);

    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("ไม่สามารถบันทึกการรับทราบได้");
    });
    // Accepting updated policies never leads to the new-user intro.
    expect(acknowledgeMock).toHaveBeenCalledWith("/", false);

    expect(screen.getAllByRole("button", { name: "ออกจากระบบ" }).length).toBeGreaterThanOrEqual(1);
    const privacyLinks = screen.getAllByRole("link", { name: "จัดการข้อมูลหรือลบบัญชี" });
    expect(privacyLinks.some((link) => link.getAttribute("href") === "/me/privacy")).toBe(true);
    for (const link of screen.getAllByRole("link", { name: "ข้อกำหนดการใช้งาน" })) {
      expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("shows offline error feedback when acknowledgePoliciesAction rejects cleanly", async () => {
    const user = userEvent.setup();
    acknowledgeMock.mockRejectedValueOnce(new Error("Network failure"));

    render(
      <WelcomeForm
        isPolicyUpdate={false}
        nextPath="/sell"
        policyDateLabel="4 ธ.ค. 2569"
        changes={POLICY_CHANGES_BY_VERSION["2026-12-28"]!.changes}
      />,
    );

    await user.click(screen.getByLabelText(/ข้อกำหนดการใช้งาน/));
    await user.click(screen.getByLabelText(/ประกาศความเป็นส่วนตัว/));
    await user.click(screen.getByRole("button", { name: "รับทราบและเริ่มใช้งาน" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(OFFLINE_BANNER_COPY);
    });
  });

  it("renders the site banner inside the right column alongside main, not above the brand panel", () => {
    render(
      <StatusProvider maintenanceBanner="ปิดปรับปรุงชั่วคราว">
        <WelcomeForm
          isPolicyUpdate={false}
          nextPath="/sell"
          policyDateLabel="4 ธ.ค. 2569"
          changes={POLICY_CHANGES_BY_VERSION["2026-12-28"]!.changes}
        />
      </StatusProvider>,
    );

    const banners = screen.getAllByRole("complementary", { name: "ประกาศจากทีม" });
    expect(banners).toHaveLength(1);
    const banner = banners[0]!;
    const brandPanel = screen.getByRole("complementary", { name: "เกี่ยวกับตลาดหอ" });
    const main = screen.getByRole("main");

    expect(banner.parentElement).toBe(main.parentElement);
    expect(brandPanel.parentElement).not.toBe(banner.parentElement);
    expect(banner.nextElementSibling).toBe(main);
  });
});
