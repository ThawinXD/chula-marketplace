import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog, Dialog, resetOverlayStackForTest, Sheet } from "./dialog";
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
    resetOverlayStackForTest();
    mockMatchMedia(false);
  });

  afterEach(() => {
    cleanup();
    resetOverlayStackForTest();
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

  it("closes only the topmost stacked overlay per Escape and keeps scroll locked until all close", () => {
    function StackedDemo() {
      const [sheetOpen, setSheetOpen] = useState(true);
      const [confirmOpen, setConfirmOpen] = useState(true);
      return (
        <>
          <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="ตัวกรอง">
            <button type="button" onClick={() => setSheetOpen(false)}>
              ตกลง
            </button>
          </Sheet>
          <ConfirmDialog
            open={confirmOpen}
            onClose={() => setConfirmOpen(false)}
            onConfirm={() => {}}
            title="ลบประกาศ"
            description="ไม่สามารถย้อนกลับได้"
            confirmLabel="ลบ"
          />
        </>
      );
    }

    render(<StackedDemo />);

    const alertDialog = screen.getByRole("alertdialog", { name: "ลบประกาศ" });
    const labelledBy = alertDialog.getAttribute("aria-labelledby");
    const describedBy = alertDialog.getAttribute("aria-describedby");
    expect(labelledBy).toBeTruthy();
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)?.textContent).toBe("ลบประกาศ");
    expect(document.getElementById(describedBy!)?.textContent).toBe("ไม่สามารถย้อนกลับได้");
    expect(document.body.style.overflow).toBe("hidden");

    // First Escape closes only the topmost ConfirmDialog; Sheet stays open and body scroll stays locked.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(screen.getByRole("dialog", { name: "ตัวกรอง" })).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");

    // Second Escape closes the remaining Sheet and restores body scroll.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  it("preserves scroll lock on out-of-order unmount and blocks Escape through non-dismissible top overlay", () => {
    function OutOfOrderDemo() {
      const [baseOpen, setBaseOpen] = useState(true);
      const [topOpen, setTopOpen] = useState(true);
      const [topLoading, setTopLoading] = useState(true);
      return (
        <>
          <Dialog open={baseOpen} onClose={() => setBaseOpen(false)} title="พื้นหลัง">
            <button type="button" onClick={() => setBaseOpen(false)}>
              ปิดพื้นหลัง
            </button>
          </Dialog>
          <ConfirmDialog
            open={topOpen}
            onClose={() => setTopOpen(false)}
            onConfirm={() => {}}
            title="กำลังลบ"
            description="รอสักครู่"
            confirmLabel="ลบ"
            loading={topLoading}
          />
          <button type="button" onClick={() => setBaseOpen(false)}>
            force-unmount-base
          </button>
          <button type="button" onClick={() => setTopLoading(false)}>
            finish-loading
          </button>
        </>
      );
    }

    render(<OutOfOrderDemo />);
    expect(document.body.style.overflow).toBe("hidden");

    // Non-dismissible top overlay absorbs Escape so base dialog cannot close underneath it.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("alertdialog", { name: "กำลังลบ" })).toBeTruthy();
    expect(screen.getByRole("dialog", { name: "พื้นหลัง" })).toBeTruthy();

    // Unmounting base overlay out-of-order must NOT unlock body scroll while top overlay is open.
    fireEvent.click(screen.getByRole("button", { name: "ปิดพื้นหลัง" }));
    expect(screen.queryByRole("dialog", { name: "พื้นหลัง" })).toBeNull();
    expect(screen.getByRole("alertdialog", { name: "กำลังลบ" })).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");

    // Once top finishes loading and closes via Escape, body scroll unlocks cleanly.
    fireEvent.click(screen.getByRole("button", { name: "finish-loading" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  it("does not close parent Dialog when pressing Escape on an open desktop Select inside it", () => {
    const onDialogClose = vi.fn();
    function DialogWithSelect() {
      const [val, setVal] = useState("1");
      return (
        <Dialog open onClose={onDialogClose} title="ฟอร์มผู้ดูแล">
          <Select
            label="เหตุผล"
            placeholder="เลือก"
            value={val}
            onChange={setVal}
            options={[
              { value: "1", label: "หลอกลวง" },
              { value: "2", label: "สแปม" },
            ]}
          />
        </Dialog>
      );
    }

    render(<DialogWithSelect />);
    const combo = screen.getByRole("combobox", { name: "เหตุผล" });
    fireEvent.click(combo);
    expect(combo.getAttribute("aria-expanded")).toBe("true");

    // Escape pressed from inside the Dialog/Select must only close the Select menu first.
    fireEvent.keyDown(combo, { key: "Escape" });
    expect(combo.getAttribute("aria-expanded")).toBe("false");
    expect(onDialogClose).not.toHaveBeenCalled();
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
