import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { profileErrorCopy } from "@/lib/copy/errors";
import { meFixture, metaFixture, setViewport } from "./account-test-fixtures";
import { ProfileForm } from "./profile-form";

const { updateProfileActionMock } = vi.hoisted(() => ({
  updateProfileActionMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/app/me/profile/actions", () => ({
  updateProfileAction: updateProfileActionMock,
  setAvatarAction: vi.fn(),
  removeAvatarAction: vi.fn(),
}));
vi.mock("@/app/sell/actions", () => ({ requestUploadSlotsAction: vi.fn() }));

function renderForm() {
  return render(<ProfileForm me={meFixture()} meta={metaFixture()} />);
}

describe("ProfileForm", () => {
  beforeEach(() => {
    setViewport(false);
    updateProfileActionMock.mockReset();
  });
  afterEach(cleanup);

  it("shows the name counter on the Google-name row", () => {
    renderForm();
    const counter = screen.getByTestId("custom-name-counter");
    expect(counter.textContent).toBe("3/20");
    expect(counter.parentElement?.textContent).toContain("ใช้ชื่อจาก Google: ณัฐ ส.");
  });

  it("says a LINE id was found and hides the buyer preview while the name is rejected", () => {
    renderForm();
    // The inline (mobile) preview and the desktop aside both carry this label.
    expect(screen.getAllByText("ผู้ซื้อจะเห็นในหน้าประกาศ")).toHaveLength(2);

    fireEvent.change(screen.getByLabelText("ชื่อที่แสดง"), {
      target: { value: "ณัฐ ไลน์ nat.champa" },
    });

    expect(screen.getByRole("alert").textContent).toBe(
      "ชื่อนี้มีไอดีไลน์ ใส่ช่องทางติดต่อในประกาศแทน",
    );
    expect(screen.getAllByText("ผู้ซื้อจะเห็นในหน้าประกาศ")).toHaveLength(1);
  });

  it("has a full-width save bar for mobile and outlined cancel beside save for desktop", () => {
    renderForm();
    const saves = screen.getAllByRole("button", { name: "บันทึก" });
    expect(saves).toHaveLength(2);
    expect(saves.some((b) => b.className.includes("w-full"))).toBe(true);
    const cancel = screen.getByRole("button", { name: "ยกเลิก" });
    expect(cancel.className).toContain("border-border");
  });

  it("puts the delete-saved-contacts link on its own line on mobile", () => {
    render(
      <ProfileForm
        me={meFixture({
          profile: {
            ...meFixture().profile,
            defaultContactLinks: { line: "nat.champa" },
          },
        })}
        meta={metaFixture()}
      />,
    );
    const link = screen.getByRole("button", { name: "ลบช่องทางที่บันทึกไว้" });
    expect(link.parentElement?.className).toContain("flex-col");
    expect(link.parentElement?.className).toContain("md:flex-row");
  });

  it("maps server contactLinks.*, defaultDormBuildingId, and LENGTH customName errors to their fields", async () => {
    updateProfileActionMock.mockResolvedValueOnce({
      ok: false,
      code: "VALIDATION_FAILED",
      fields: {
        customName: "LENGTH",
        defaultDormBuildingId: "UNKNOWN_DORM_BUILDING",
        "contactLinks.line": "INVALID_LINE_CONTACT",
        "contactLinks.instagram": "INVALID_INSTAGRAM_CONTACT",
        "contactLinks.facebook": "INVALID_FACEBOOK_CONTACT",
      },
    });

    const { container } = renderForm();
    fireEvent.change(screen.getByLabelText("ชื่อที่แสดง"), {
      target: { value: "พี่นัท" },
    });

    const form = container.querySelector("form")!;
    await act(async () => {
      fireEvent.submit(form);
    });

    expect(screen.getByText(/ชื่อที่แสดงยาวได้ไม่เกิน/)).toBeTruthy();
    expect(screen.getByText("ตึกที่เลือกไม่ถูกต้องหรือไม่มีในระบบ")).toBeTruthy();
    expect(screen.getByText(/ใส่ LINE ID/)).toBeTruthy();
    expect(screen.getByText(/ใส่ชื่อผู้ใช้ Instagram/)).toBeTruthy();
    expect(screen.getByText(/วางลิงก์โปรไฟล์จาก facebook.com/)).toBeTruthy();
    expect(screen.getByText("ข้อมูลบางช่องไม่ถูกต้อง กรุณาตรวจสอบอีกครั้ง")).toBeTruthy();
  });

  it("resets saving state and shows offline banner when updateProfileAction rejects", async () => {
    updateProfileActionMock.mockRejectedValueOnce(new Error("Server action skew"));

    const { container } = renderForm();
    fireEvent.change(screen.getByLabelText("ชื่อที่แสดง"), {
      target: { value: "พี่นัทคนดี" },
    });

    const form = container.querySelector("form")!;
    await act(async () => {
      fireEvent.submit(form);
    });

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(profileErrorCopy("OFFLINE"));
    });
    const saveButtons = screen.getAllByRole("button", { name: "บันทึก" }) as HTMLButtonElement[];
    expect(saveButtons.every((b) => !b.disabled)).toBe(true);
  });
});
