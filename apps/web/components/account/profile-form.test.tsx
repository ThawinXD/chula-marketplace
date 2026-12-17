import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { meFixture, metaFixture, setViewport } from "./account-test-fixtures";
import { ProfileForm } from "./profile-form";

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
  updateProfileAction: vi.fn(),
  setAvatarAction: vi.fn(),
  removeAvatarAction: vi.fn(),
}));
vi.mock("@/app/sell/actions", () => ({ requestUploadSlotsAction: vi.fn() }));

function renderForm() {
  return render(<ProfileForm me={meFixture()} meta={metaFixture()} />);
}

describe("ProfileForm", () => {
  beforeEach(() => setViewport(false));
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
});
