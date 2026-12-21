import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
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

  it("resets inputs and stale results on route query-param navigation and drops out-of-order search results", async () => {
    let resolveFirst!: (val: unknown) => void;
    let resolveSecond!: (val: unknown) => void;
    queryLogsMock
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockReturnValueOnce(new Promise((r) => (resolveSecond = r)));

    const TARGET_A = "11111111-1111-4111-8111-111111111111";
    const TARGET_B = "22222222-2222-4222-8222-222222222222";

    const { container, rerender } = render(
      <AdminLogsClient
        initialTargetId={TARGET_A}
        defaultFromDate="2026-12-01"
        defaultToDate="2026-12-15"
      />,
    );

    expect((screen.getByLabelText("เป้าหมาย (รหัสประกาศหรือผู้ใช้)") as HTMLInputElement).value).toBe(TARGET_A);

    fireEvent.click(screen.getByRole("combobox", { name: "วัตถุประสงค์ (บังคับ)" }));
    fireEvent.click(screen.getAllByRole("option")[0]!.querySelector("button")!);
    const form = container.querySelector("form")!;
    fireEvent.submit(form);
    fireEvent.submit(form);

    await act(async () => {
      resolveSecond({
        ok: true,
        data: {
          logs: [
            {
              id: "log-new",
              eventType: "LISTING_RESTORED",
              actorId: TARGET_A,
              actorType: "ADMIN",
              targetId: TARGET_A,
              ipAddress: "127.0.0.1",
              userAgent: null,
              metadata: null,
              createdAt: "2026-12-15T10:00:00.000Z",
            },
          ],
        },
      });
    });
    expect(screen.getByText(/LISTING_RESTORED/)).toBeTruthy();

    await act(async () => {
      resolveFirst({
        ok: true,
        data: {
          logs: [
            {
              id: "log-old",
              eventType: "LISTING_SOLD",
              actorId: TARGET_A,
              actorType: "SELLER",
              targetId: TARGET_A,
              ipAddress: "127.0.0.1",
              userAgent: null,
              metadata: null,
              createdAt: "2026-12-15T09:00:00.000Z",
            },
          ],
        },
      });
    });
    expect(screen.queryByText(/LISTING_SOLD/)).toBeNull();
    expect(screen.getByText(/LISTING_RESTORED/)).toBeTruthy();

    rerender(
      <AdminLogsClient
        initialTargetId={TARGET_B}
        defaultFromDate="2026-12-01"
        defaultToDate="2026-12-15"
      />,
    );
    expect((screen.getByLabelText("เป้าหมาย (รหัสประกาศหรือผู้ใช้)") as HTMLInputElement).value).toBe(TARGET_B);
    expect(screen.queryByText(/LISTING_RESTORED/)).toBeNull();
  });
});
