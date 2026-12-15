import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContactCard } from "./contact-card";
import { ItemViewerProvider } from "./item-viewer-context";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock("@/app/items/[id]/actions", () => ({
  submitReportAction: vi.fn(async () => ({ ok: true })),
}));

describe("ContactCard inside ItemViewerProvider", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("");
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("renders guest state without triggering an infinite re-render loop or contact-state fetch", () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-guest-1">
        <ContactCard itemId="item-guest-1" />
      </ItemViewerProvider>,
    );

    expect(screen.getByRole("button", { name: "ดูช่องทางติดต่อ" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("fetches /api/items/[id]/contact-state exactly once for signed-in users without looping", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ state: "READY", remainingToday: 29 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-auth-1">
        <ContactCard itemId="item-auth-1" />
      </ItemViewerProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/เหลือสิทธิ์ดูช่องทางติดต่อวันนี้ 29 ครั้ง/)).toBeTruthy();
    });

    // Wait a tick to ensure no follow-up effect re-triggers fetch
    await new Promise((r) => setTimeout(r, 50));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
