import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminLogsClient } from "./admin-logs-client";

const queryLogsMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/app/admin/actions", () => ({
  queryAdminAccessLogsAction: (...args: unknown[]) => queryLogsMock(...args),
}));

describe("AdminLogsClient accessibility", () => {
  beforeEach(() => {
    queryLogsMock.mockReset();
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(cleanup);

  it("renders a keyboard-accessible expand toggle button with aria-expanded for metadata rows", async () => {
    queryLogsMock.mockResolvedValue({
      ok: true,
      data: {
        logs: [
          {
            id: "log-1",
            eventType: "ADMIN_ITEM_REMOVED",
            actorId: "11111111-1111-4111-8111-111111111111",
            actorType: "ADMIN",
            targetId: "22222222-2222-4222-8222-222222222222",
            ipAddress: "127.0.0.1",
            userAgent: "Mozilla/5.0 Chrome/120.0",
            metadata: { reason: "SCAM" },
            createdAt: "2026-12-15T10:00:00.000Z",
          },
        ],
      },
    });

    render(<AdminLogsClient defaultFromDate="2026-12-01" defaultToDate="2026-12-15" />);

    const purposeCombo = screen.getByRole("combobox", { name: "วัตถุประสงค์ (บังคับ)" });
    fireEvent.click(purposeCombo);
    fireEvent.click(screen.getAllByRole("option")[0]!.querySelector("button")!);
    fireEvent.click(screen.getByRole("button", { name: "ค้นหา" }));

    const toggleBtn = await screen.findByRole("button", { name: /ADMIN_ITEM_REMOVED/ });
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("false");

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/"reason": "SCAM"/)).toBeTruthy();

    fireEvent.click(toggleBtn);
    expect(toggleBtn.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/"reason": "SCAM"/)).toBeNull();
  });
});
