import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DetailMobileMenu } from "./detail-mobile-menu";

const openReportFlowMock = vi.fn();

vi.mock("@/components/ui/dialog", async () => {
  const actual = await vi.importActual<typeof import("@/components/ui/dialog")>(
    "@/components/ui/dialog",
  );
  return actual;
});

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock("./item-viewer-context", () => ({
  useOptionalItemViewer: () => ({
    isOwner: false,
    reported: false,
    openReportFlow: openReportFlowMock,
    setViewerRole: vi.fn(),
  }),
}));

vi.mock("./share-button", () => ({
  useShareListing: () => ({
    handleShare: vi.fn(),
    shareFallbackDialog: null as ReactNode,
  }),
}));

describe("DetailMobileMenu accessibility", () => {
  beforeEach(() => {
    openReportFlowMock.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("moves focus across menu items with Arrow/Home/End and stops Escape from reaching window", () => {
    const windowEsc = vi.fn();
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") windowEsc(e);
    };
    window.addEventListener("keydown", onWindowKeyDown);

    render(<DetailMobileMenu item={{ id: "11111111-1111-4111-8111-111111111111", title: "พัดลม", priceThb: 300 }} />);

    const trigger = screen.getByRole("button", { name: "ตัวเลือกเพิ่มเติม" });
    fireEvent.click(trigger);

    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(2);
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(items[0]!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items[1]);

    fireEvent.keyDown(items[1]!, { key: "Home" });
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(items[0]!, { key: "End" });
    expect(document.activeElement).toBe(items[1]);

    fireEvent.keyDown(items[1]!, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
    expect(windowEsc).not.toHaveBeenCalled();

    window.removeEventListener("keydown", onWindowKeyDown);
  });
});
