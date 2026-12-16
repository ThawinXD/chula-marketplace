import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ContactCard, formatContactDisplay } from "./contact-card";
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

vi.mock("@/app/me/listings/actions", () => ({
  endListingAction: vi.fn(async () => ({ ok: true })),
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

  it("renders guest card with direct desktop Google button and mobile login sheet trigger without fetching", async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-guest-1">
        <ContactCard itemId="item-guest-1" />
      </ItemViewerProvider>,
    );

    const desktopSignIn = screen.getByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" });
    expect(desktopSignIn.getAttribute("href")).toContain("/api/auth/google/start?next=%2Fitems%2Fitem-guest-1");
    expect(fetchMock).not.toHaveBeenCalled();

    const mobilePromptBtn = screen.getByRole("button", { name: "เข้าสู่ระบบเพื่อดูช่องทางติดต่อ" });
    await user.click(mobilePromptBtn);
    expect(screen.getByRole("dialog")).toBeTruthy();
  });

  it("fetches /api/items/[id]/contact-state once for signed-in users and formats revealed handles", async () => {
    const user = userEvent.setup();
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ state: "READY", remainingToday: 29 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            remainingToday: 28,
            links: {
              line: "https://line.me/ti/p/~nat.champa",
              instagram: "https://www.instagram.com/nat.sells/",
              facebook: "https://www.facebook.com/nat.s",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-auth-1">
        <ContactCard itemId="item-auth-1" />
      </ItemViewerProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/วันนี้ดูช่องทางติดต่อได้อีก 29 ครั้ง/).length).toBeGreaterThanOrEqual(1);
    });

    await new Promise((r) => setTimeout(r, 50));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getAllByRole("button", { name: "ดูช่องทางติดต่อ" })[0]!);

    await waitFor(() => {
      expect(screen.getByText("nat.champa")).toBeTruthy();
      expect(screen.getByText("@nat.sells")).toBeTruthy();
      expect(screen.getByText("facebook.com/nat.s")).toBeTruthy();
      expect(screen.getByText(/วันนี้ดูช่องทางติดต่อได้อีก 28 ครั้ง/)).toBeTruthy();
    });
  });

  it("renders owner contact view with แก้ไขประกาศ and ขายแล้ว actions", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          state: "OWNER",
          links: { line: "https://line.me/ti/p/~nat.champa" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-own-1">
        <ContactCard itemId="item-own-1" />
      </ItemViewerProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "ช่องทางติดต่อของคุณ" })).toBeTruthy();
      expect(screen.getAllByRole("link", { name: "แก้ไขประกาศ" })[0]!.getAttribute("href")).toBe(
        "/items/item-own-1/edit",
      );
      expect(screen.getAllByRole("button", { name: "ขายแล้ว" }).length).toBeGreaterThanOrEqual(1);
    });
  });

  it("formats normalized contact URLs into clean handles and paths", () => {
    expect(formatContactDisplay("line", "https://line.me/ti/p/~nat.champa")).toBe("nat.champa");
    expect(formatContactDisplay("instagram", "https://www.instagram.com/nat.sells/")).toBe("@nat.sells");
    expect(formatContactDisplay("facebook", "https://www.facebook.com/nat.s/")).toBe("facebook.com/nat.s");
    expect(formatContactDisplay("line", "e2e_seller_line_01")).toBe("e2e_seller_line_01");
  });
});
