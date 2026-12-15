import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, Dialog, Sheet } from "./dialog";
import { Select } from "./select";

function mockMatchMedia(matches: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches,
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

describe("Dialog, Sheet, ConfirmDialog, and Select keyboard accessibility", () => {
  beforeEach(() => {
    mockMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    document.body.style.overflow = "";
    vi.restoreAllMocks();
  });

  it("moves focus into Dialog, traps Tab, closes on Escape, and restores focus to trigger", () => {
    function Demo() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button type="button" onClick={() => setOpen(true)}>
            เปิดกล่อง
          </button>
          <Dialog open={open} onClose={() => setOpen(false)} title="ทดสอบกล่อง">
            <input aria-label="ช่องข้อความ" />
            <button type="button">บันทึก</button>
          </Dialog>
        </div>
      );
    }

    render(<Demo />);
    const trigger = screen.getByRole("button", { name: "เปิดกล่อง" });
    trigger.focus();
    fireEvent.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "ทดสอบกล่อง" });
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.contains(document.activeElement)).toBe(true);

    const saveBtn = screen.getByRole("button", { name: "บันทึก" });
    const closeBtn = screen.getByRole("button", { name: "ปิด" });

    // Tabbing from the last focusable wraps to the first focusable
    saveBtn.focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab from the first focusable wraps to the last focusable
    fireEvent.keyDown(window, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(saveBtn);

    // Escape closes and restores focus to the trigger button
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("ignores Escape and backdrop clicks on non-dismissible Dialog", () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="บังคับยืนยัน" dismissible={false}>
        <button type="button">ยืนยัน</button>
      </Dialog>,
    );

    const dialog = screen.getByRole("dialog", { name: "บังคับยืนยัน" });
    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(dialog);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("closes Sheet on Escape and supports ConfirmDialog unique aria links", () => {
    const onSheetClose = vi.fn();
    const onConfirmClose = vi.fn();
    render(
      <>
        <Sheet open onClose={onSheetClose} title="ตัวกรอง">
          <button type="button">ตกลง</button>
        </Sheet>
        <ConfirmDialog
          open
          onClose={onConfirmClose}
          onConfirm={() => {}}
          title="ลบประกาศ"
          description="ไม่สามารถย้อนกลับได้"
          confirmLabel="ลบ"
        />
      </>,
    );

    const alertDialog = screen.getByRole("alertdialog", { name: "ลบประกาศ" });
    const labelledBy = alertDialog.getAttribute("aria-labelledby");
    const describedBy = alertDialog.getAttribute("aria-describedby");
    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)?.textContent).toBe("ลบประกาศ");
    expect(document.getElementById(describedBy!)?.textContent).toBe("ไม่สามารถย้อนกลับได้");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onSheetClose).toHaveBeenCalledTimes(1);
    expect(onConfirmClose).toHaveBeenCalledTimes(1);
  });

  it("navigates desktop Select with ArrowDown, End, Home, typeahead, Enter, and Escape", () => {
    function SelectDemo() {
      const [val, setVal] = useState("");
      return (
        <Select
          label="ตึก"
          placeholder="เลือกตึก"
          value={val}
          onChange={setVal}
          options={[
            { value: "1", label: "ตึกจำปี" },
            { value: "2", label: "ตึกชวนชม", disabled: true },
            { value: "3", label: "ตึกพุดซ้อน" },
            { value: "4", label: "พุดตาน" },
          ]}
        />
      );
    }

    render(<SelectDemo />);
    const combo = screen.getByRole("combobox", { name: "ตึก" });
    combo.focus();

    // ArrowDown opens at first non-disabled option
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    expect(combo.getAttribute("aria-expanded")).toBe("true");
    const firstActive = combo.getAttribute("aria-activedescendant");
    expect(firstActive).toMatch(/-opt-0$/);

    // ArrowDown skips disabled option index 1 and lands on index 2
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    expect(combo.getAttribute("aria-activedescendant")).toMatch(/-opt-2$/);

    // End jumps to last non-disabled option (index 3)
    fireEvent.keyDown(combo, { key: "End" });
    expect(combo.getAttribute("aria-activedescendant")).toMatch(/-opt-3$/);

    // Home jumps back to index 0
    fireEvent.keyDown(combo, { key: "Home" });
    expect(combo.getAttribute("aria-activedescendant")).toMatch(/-opt-0$/);

    // Typeahead "พ" jumps to "พุดตาน" (index 3)
    fireEvent.keyDown(combo, { key: "พ" });
    expect(combo.getAttribute("aria-activedescendant")).toMatch(/-opt-3$/);

    // Enter selects option and closes menu, keeping focus on trigger
    fireEvent.keyDown(combo, { key: "Enter" });
    expect(combo.getAttribute("aria-expanded")).toBe("false");
    expect(combo.textContent).toContain("พุดตาน");
    expect(document.activeElement).toBe(combo);

    // Open again and press Escape to close without changing selection
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    expect(combo.getAttribute("aria-expanded")).toBe("true");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(combo.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(combo);
  });
});
