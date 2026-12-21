import type { SessionInfo } from "@chula-marketplace/shared";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revokeOtherSessionsAction, revokeSessionAction } from "@/app/me/sessions/actions";
import { accountErrorCopy } from "@/lib/copy/errors";
import { SessionsClient } from "./sessions-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/app/me/sessions/actions", () => ({
  revokeSessionAction: vi.fn(),
  revokeOtherSessionsAction: vi.fn(),
}));

const NOW = "2026-12-16T12:00:00.000Z";

function session(overrides: Partial<SessionInfo>): SessionInfo {
  return {
    id: "a",
    createdIp: "203.0.113.5",
    lastIp: "203.0.113.5",
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36",
    lastActiveAt: "2026-12-16T10:00:00.000Z",
    createdAt: "2026-12-10T10:00:00.000Z",
    expiresAt: "2027-01-10T10:00:00.000Z",
    isCurrent: false,
    ...overrides,
  };
}

describe("SessionsClient", () => {
  beforeEach(() => {
    vi.mocked(revokeSessionAction).mockReset();
    vi.mocked(revokeOtherSessionsAction).mockReset();
  });

  afterEach(cleanup);

  it("lists the device in use first, with outlined sign-out buttons for the others", () => {
    render(
      <SessionsClient
        nowIso={NOW}
        initialSessions={[
          session({ id: "other" }),
          session({ id: "current", isCurrent: true, lastIp: "198.51.100.7" }),
        ]}
      />,
    );
    const cards = screen.getAllByTestId("session-card");
    expect(within(cards[0]!).getByText("อุปกรณ์นี้")).toBeTruthy();
    expect(cards[0]!.textContent).toContain("IP 198.51.100.7");
    expect(within(cards[0]!).queryByRole("button")).toBeNull();

    const revoke = within(cards[1]!).getByRole("button", { name: "ออกจากระบบอุปกรณ์นี้" });
    expect(revoke.className).toContain("border-border");
    expect(revoke.className).not.toContain("bg-danger");
  });

  it("offers signing out every other device in a mobile bar and inline on desktop", () => {
    render(
      <SessionsClient
        nowIso={NOW}
        initialSessions={[session({ id: "current", isCurrent: true }), session({ id: "other" })]}
      />,
    );
    const buttons = screen.getAllByRole("button", { name: "ออกจากระบบอุปกรณ์อื่นทั้งหมด" });
    expect(buttons).toHaveLength(2);
    expect(buttons.some((b) => b.closest(".fixed"))).toBe(true);
  });

  it("has no sign-out-all action when this is the only device", () => {
    render(
      <SessionsClient nowIso={NOW} initialSessions={[session({ id: "c", isCurrent: true })]} />,
    );
    expect(screen.queryByRole("button", { name: "ออกจากระบบอุปกรณ์อื่นทั้งหมด" })).toBeNull();
  });

  it("clears busy state, closes dialog, and surfaces offline copy if session revoke actions reject", async () => {
    vi.mocked(revokeSessionAction).mockRejectedValueOnce(new Error("RPC error"));
    vi.mocked(revokeOtherSessionsAction).mockRejectedValueOnce(new Error("RPC error"));

    render(
      <SessionsClient
        nowIso={NOW}
        initialSessions={[session({ id: "current", isCurrent: true }), session({ id: "other" })]}
      />,
    );

    const revokeBtn = screen.getByRole("button", { name: "ออกจากระบบอุปกรณ์นี้" }) as HTMLButtonElement;
    fireEvent.click(revokeBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(accountErrorCopy("OFFLINE"));
    });
    expect(revokeBtn.disabled).toBe(false);
    expect(screen.getAllByTestId("session-card")).toHaveLength(2);

    fireEvent.click(screen.getAllByRole("button", { name: "ออกจากระบบอุปกรณ์อื่นทั้งหมด" })[0]!);
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "ออกจากระบบอุปกรณ์อื่น" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(screen.getByRole("alert").textContent).toContain(accountErrorCopy("OFFLINE"));
    });
  });
});
