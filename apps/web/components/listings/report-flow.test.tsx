import { LIMITS } from "@chula-marketplace/shared";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHeaderProfileTestState } from "@/lib/header-profile";
import { ReportFlow } from "./report-flow";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  showToast: vi.fn(),
  submitReportAction: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: mocks.showToast }),
}));

vi.mock("@/app/items/[id]/actions", () => ({
  submitReportAction: mocks.submitReportAction,
}));

function setViewport(desktop: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: desktop,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
}

function renderFlow(props: Partial<Parameters<typeof ReportFlow>[0]> = {}) {
  const onClose = vi.fn();
  const onMarkedReported = vi.fn();
  render(
    <ReportFlow
      itemId="item-r-1"
      open
      signedInHint
      alreadyReported={false}
      onClose={onClose}
      onMarkedReported={onMarkedReported}
      {...props}
    />,
  );
  return { onClose, onMarkedReported };
}

describe("ReportFlow", () => {
  beforeEach(() => {
    setViewport(false);
    resetHeaderProfileTestState();
    mocks.push.mockReset();
    mocks.showToast.mockReset();
    mocks.submitReportAction.mockReset();
  });

  afterEach(() => {
    cleanup();
    resetHeaderProfileTestState();
  });

  it("asks guests to sign in first and returns them to the report", async () => {
    const user = userEvent.setup();
    const { onClose } = renderFlow({ signedInHint: false });

    const prompt = screen.getByRole("dialog", { name: "เข้าสู่ระบบเพื่อรายงานประกาศ" });
    expect(within(prompt).getByText(/เพื่อป้องกันการกลั่นแกล้งผู้ขาย/)).toBeTruthy();
    expect(
      within(prompt).getByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" }).getAttribute("href"),
    ).toBe(`/api/auth/google/start?next=${encodeURIComponent("/items/item-r-1?report=1")}`);
    await user.click(within(prompt).getByRole("button", { name: "ไว้ทีหลัง" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("walks through the two mobile steps and shows what happens next", async () => {
    const user = userEvent.setup();
    mocks.submitReportAction.mockResolvedValue({ ok: true });
    const { onMarkedReported } = renderFlow();
    expect(screen.getByRole("dialog", { name: "รายงานประกาศ" })).toBeTruthy();

    for (const label of [
      "หลอกลวง / มิจฉาชีพ",
      "สินค้าต้องห้าม",
      "ช่องทางติดต่อปลอม",
      "สแปม / ประกาศซ้ำ",
      "อื่น ๆ",
    ]) {
      expect(screen.getByRole("radio", { name: new RegExp(label) })).toBeTruthy();
    }
    const next = screen.getByRole("button", { name: "ถัดไป" }) as HTMLButtonElement;
    expect(next.disabled).toBe(true);

    await user.click(screen.getByRole("radio", { name: /หลอกลวง \/ มิจฉาชีพ/ }));
    await user.click(next);

    expect(screen.getByText("ขั้นที่ 2 จาก 2 · รายละเอียด")).toBeTruthy();
    expect(
      screen.getByText(
        "อย่าโอนเงินก่อนเห็นของจริง หากโอนไปแล้ว ให้เก็บแชทและสลิปไว้ แล้วแจ้งความกับตำรวจโดยเร็ว",
      ),
    ).toBeTruthy();
    expect(screen.getByText(`0/${LIMITS.reportDetailsMaxChars}`)).toBeTruthy();
    expect(screen.getByText("ผู้ขายจะไม่เห็นว่าใครเป็นผู้รายงาน")).toBeTruthy();

    await user.type(screen.getByRole("textbox"), "ขอโอนก่อน");
    await user.click(screen.getByRole("button", { name: "ส่งรายงาน" }));

    const done = await screen.findByRole("dialog", { name: "ส่งรายงานแล้ว ขอบคุณ" });
    expect(mocks.submitReportAction).toHaveBeenCalledWith("item-r-1", {
      reason: "SCAM",
      details: "ขอโอนก่อน",
    });
    expect(onMarkedReported).toHaveBeenCalled();
    expect(within(done).getByText("ผู้ขายจะไม่รู้ว่าใครเป็นผู้รายงาน")).toBeTruthy();
    expect(
      within(done).getByText("หากพบการละเมิด ผู้ดูแลจะลบประกาศหรือระงับบัญชีผู้ขาย"),
    ).toBeTruthy();
    expect(
      within(done).getByText("ประกาศที่ถูกลบจะหายไปจากตลาด เราไม่ส่งผลการตรวจสอบกลับมา"),
    ).toBeTruthy();
  });

  it("on mobile shows a toast instead of a sheet when the listing was already reported", async () => {
    const { onClose } = renderFlow({ alreadyReported: true });

    await waitFor(() => {
      expect(mocks.showToast).toHaveBeenCalledWith("คุณรายงานประกาศนี้ไปแล้ว", { tone: "alert" });
      expect(onClose).toHaveBeenCalled();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("turns a 409 ALREADY_REPORTED answer into the toast on mobile", async () => {
    const user = userEvent.setup();
    mocks.submitReportAction.mockResolvedValue({ ok: false, code: "ALREADY_REPORTED" });
    const { onClose, onMarkedReported } = renderFlow();

    await user.click(screen.getByRole("radio", { name: /สแปม/ }));
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await user.click(screen.getByRole("button", { name: "ส่งรายงาน" }));

    await waitFor(() => {
      expect(onMarkedReported).toHaveBeenCalled();
      expect(mocks.showToast).toHaveBeenCalledWith("คุณรายงานประกาศนี้ไปแล้ว", { tone: "alert" });
      expect(onClose).toHaveBeenCalled();
    });
  });

  it("uses one dialog with both steps on desktop", async () => {
    setViewport(true);
    const user = userEvent.setup();
    const { onClose } = renderFlow();

    const dialog = await screen.findByRole("dialog", { name: "รายงานประกาศ" });
    expect(
      within(dialog).getByText("เลือกเหตุผลที่ตรงที่สุด แล้วเพิ่มรายละเอียดได้ถ้าต้องการ"),
    ).toBeTruthy();
    expect((within(dialog).getByRole("button", { name: "ส่งรายงาน" }) as HTMLButtonElement).disabled).toBe(
      true,
    );
    await user.click(within(dialog).getByRole("radio", { name: /สินค้าต้องห้าม/ }));
    expect((within(dialog).getByRole("button", { name: "ส่งรายงาน" }) as HTMLButtonElement).disabled).toBe(
      false,
    );
    await user.click(within(dialog).getByRole("button", { name: "ยกเลิก" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("switches to login view on UNAUTHENTICATED and redirects to /welcome on POLICY_ACK_REQUIRED", async () => {
    const user = userEvent.setup();
    mocks.submitReportAction.mockResolvedValueOnce({ ok: false, code: "UNAUTHENTICATED" });
    const { onClose } = renderFlow();

    await user.click(screen.getByRole("radio", { name: /สแปม/ }));
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await user.click(screen.getByRole("button", { name: "ส่งรายงาน" }));

    expect(await screen.findByRole("dialog", { name: "เข้าสู่ระบบเพื่อรายงานประกาศ" })).toBeTruthy();

    cleanup();
    mocks.submitReportAction.mockResolvedValueOnce({ ok: false, code: "POLICY_ACK_REQUIRED" });
    const second = renderFlow();
    await user.click(screen.getByRole("radio", { name: /สแปม/ }));
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    await user.click(screen.getByRole("button", { name: "ส่งรายงาน" }));

    await waitFor(() => {
      expect(second.onClose).toHaveBeenCalled();
      expect(mocks.push).toHaveBeenCalledWith("/welcome?next=%2Fitems%2Fitem-r-1%3Freport%3D1");
    });
    expect(onClose).not.toHaveBeenCalled();
  });

  it("resets submitting state and displays offline copy if submitReportAction rejects", async () => {
    const user = userEvent.setup();
    mocks.submitReportAction.mockRejectedValueOnce(new Error("RPC timeout"));
    renderFlow();

    await user.click(screen.getByRole("radio", { name: /สแปม/ }));
    await user.click(screen.getByRole("button", { name: "ถัดไป" }));
    const submitBtn = screen.getByRole("button", { name: "ส่งรายงาน" }) as HTMLButtonElement;
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("ระบบปิดปรับปรุงชั่วคราว");
    });
    expect(submitBtn.disabled).toBe(false);
  });
});
