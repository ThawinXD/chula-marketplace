import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AdminReleaseHoldDialog,
  AdminRemoveDialog,
  AdminResetProfileDialog,
  buildRemovalReasonOptions,
} from "./admin-dialogs";

const ITEM_ID = "44444444-4444-4444-8444-444444444444";

function mockMatchMedia() {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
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

describe("admin dialogs", () => {
  beforeEach(mockMatchMedia);
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("counts reports per reason, marks the preselected one and always explains สินค้าต้องห้าม", () => {
    const options = buildRemovalReasonOptions(
      [{ reason: "SCAM" }, { reason: "SCAM" }, { reason: "FAKE_CONTACT" }],
      "SCAM",
    );
    const byValue = Object.fromEntries(options.map((o) => [o.value, o.description]));
    expect(byValue.SCAM).toBe("ถูกรายงาน 2 ครั้ง · เลือกไว้ให้");
    expect(byValue.FAKE_CONTACT).toBe("ถูกรายงาน 1 ครั้ง");
    expect(byValue.PROHIBITED_ITEM).toBe("บุหรี่ไฟฟ้า ยา อาวุธ ของปลอม แอลกอฮอล์");
    expect(byValue.SPAM).toBeUndefined();
  });

  it("explains the preselected reason under the menu and records the admin's ID", () => {
    render(
      <AdminRemoveDialog
        open
        onClose={() => {}}
        item={{
          itemId: ITEM_ID,
          title: "โต๊ะพับญี่ปุ่น",
          priceThb: 180,
          sellerName: "ณัฐ ส.",
          coverImageBaseUrl: "",
          legalHold: false,
          suggestedReason: "SCAM",
          reports: [
            {
              id: "r1",
              reason: "SCAM",
              details: null,
              countsTowardAutoHide: true,
              status: "OPEN",
              reporterVerified: true,
              reporterAccountAgeDays: 100,
              resolvedBy: null,
              resolvedAt: null,
              createdAt: "2026-12-04T00:00:00.000Z",
            },
          ],
        }}
        loading={false}
        error={null}
        onSubmit={() => {}}
      />,
    );

    expect(screen.getByText("เลือกไว้ให้จากเหตุผลที่ถูกรายงานมากที่สุด เปลี่ยนได้")).toBeTruthy();
    expect(screen.getByText("฿180 · ณัฐ ส. · 1 รายงาน")).toBeTruthy();
    expect(
      screen.getByText("การกระทำนี้จะถูกบันทึกใน access log พร้อมรหัสผู้ดูแล"),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "ยกเลิก" })).toBeTruthy();
  });

  it("shows the listing's state and hold date in the release summary", () => {
    render(
      <AdminReleaseHoldDialog
        open
        onClose={() => {}}
        item={{
          id: ITEM_ID,
          title: "iPhone 13",
          priceThb: 4500,
          coverImageBaseUrl: "",
          legalHoldSince: "2026-12-04T07:18:00.000Z",
          isEnded: true,
          stateLabel: "ลบโดยผู้ดูแล 4 ธ.ค.",
        }}
        loading={false}
        error={null}
        onSubmit={() => {}}
      />,
    );

    expect(screen.getByText("฿4,500 · ลบโดยผู้ดูแล 4 ธ.ค. · ระงับตั้งแต่ 4 ธ.ค.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "ปลดการระงับ" }).className).toContain("bg-danger");
  });

  it("shows the user's avatar and the ผู้ใช้อื่นไม่เห็น line when resetting a profile", () => {
    render(
      <AdminResetProfileDialog
        open
        onClose={() => {}}
        user={{ id: ITEM_ID, name: "ร้านถูกจริง", googleShortName: "ก้อง ร.", avatarUrl: null }}
        loading={false}
        error={null}
        onSubmit={() => {}}
      />,
    );

    expect(screen.getByText("ร")).toBeTruthy();
    expect(
      screen.getByText("ผู้ใช้อื่นไม่เห็นว่ามีการรีเซ็ต เจ้าของบัญชีตั้งชื่อและรูปใหม่ได้"),
    ).toBeTruthy();
  });
});
