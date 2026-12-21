import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StatusProvider, useSiteStatus } from "./status-provider";

function StatusProbe() {
  const { status, isOffline, announcement } = useSiteStatus();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="offline">{String(isOffline)}</span>
      <span data-testid="announcement">{announcement?.message ?? "none"}</span>
    </div>
  );
}

describe("StatusProvider", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-21T10:00:00.000Z"));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("refreshes /api/status on focus, online, and pageshow, dropping stale out-of-order responses", async () => {
    let resolveSlowFocus!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "ok", announcement: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<Response>((resolve) => {
            resolveSlowFocus = resolve;
          }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: "degraded",
            announcement: {
              id: "ann-new",
              message: "ค้นหาช้าลงชั่วคราว",
              dismissible: true,
              endsAt: "2026-12-21T12:00:00.000Z",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );

    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <StatusProvider maintenanceBanner={null}>
        <StatusProbe />
      </StatusProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("status").textContent).toBe("ok");

    // Trigger focus (starts slow request) then online (finishes with newer degraded status)
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("status").textContent).toBe("degraded");
    expect(screen.getByTestId("announcement").textContent).toBe("ค้นหาช้าลงชั่วคราว");

    // Late resolution from the older focus request must not overwrite newer state.
    await act(async () => {
      resolveSlowFocus(
        new Response(JSON.stringify({ status: "down", announcement: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("status").textContent).toBe("degraded");
    expect(screen.getByTestId("announcement").textContent).toBe("ค้นหาช้าลงชั่วคราว");
  });

  it("hides an active announcement automatically when its endsAt timestamp passes", async () => {
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          status: "ok",
          announcement: {
            id: "ann-expiring",
            message: "ปิดปรับปรุงคืนนี้",
            dismissible: true,
            endsAt: "2026-12-21T10:00:10.000Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    render(
      <StatusProvider maintenanceBanner={null}>
        <StatusProbe />
      </StatusProvider>,
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("announcement").textContent).toBe("ปิดปรับปรุงคืนนี้");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(11_000);
    });
    expect(screen.getByTestId("announcement").textContent).toBe("none");
  });
});
