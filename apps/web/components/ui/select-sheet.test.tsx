import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Select } from "./select";

describe("Select mobile sheet", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
  });

  it("shows the subtitle and full-width rows in a flat sheet, tinting only the selected row", () => {
    render(
      <Select
        label="ตึก (ไม่บังคับ)"
        placeholder="ไม่ระบุตึก"
        sheetTitle="เลือกตึก"
        sheetSubtitle="ไม่บังคับ"
        flatSheet
        value="10"
        onChange={() => {}}
        options={[
          { value: "", label: "ไม่ระบุตึก", description: "ประกาศจะไม่แสดงตึก" },
          { value: "10", label: "ตึกจำปา" },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("combobox"));

    const dialog = screen.getByRole("dialog", { name: "เลือกตึก" });
    expect(dialog.textContent).toContain("ไม่บังคับ");
    expect(screen.getByText("ประกาศจะไม่แสดงตึก")).toBeTruthy();
    const selected = screen.getByRole("option", { selected: true }).querySelector("button")!;
    expect(selected.className).toContain("bg-primary-soft");
    expect(selected.className).not.toContain("rounded-[10px]");
  });
});
