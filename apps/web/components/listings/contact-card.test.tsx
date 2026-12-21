import { RATE_LIMITS } from "@chula-marketplace/shared";
import { StrictMode } from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endListingAction } from "@/app/me/listings/actions";
import { myListingsErrorCopy } from "@/lib/copy/errors";
import { clearHeaderProfile, resetHeaderProfileTestState } from "@/lib/header-profile";
import { ContactCard, formatContactDisplay } from "./contact-card";
import { ItemViewerProvider, ReportDesktopButton } from "./item-viewer-context";

const routerPushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerPushMock, refresh: vi.fn() }),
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
    resetHeaderProfileTestState();
    routerPushMock.mockReset();
    vi.spyOn(document, "cookie", "get").mockReturnValue("");
    setViewport(true);
  });

  function setViewport(desktop: boolean) {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: desktop,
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

  function jsonResponse(body: unknown) {
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }

  afterEach(() => {
    cleanup();
    resetHeaderProfileTestState();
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
      expect(screen.getAllByText(/วันนี้ดูช่องทางติดต่อได้อีก 28 ครั้ง/).length).toBeGreaterThanOrEqual(1);
    });
    // Desktop: the card changes in place, no sheet opens.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("opens the contacts in a bottom sheet on mobile and reopens it from the bar without another reveal", async () => {
    const user = userEvent.setup();
    setViewport(false);
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ state: "READY", remainingToday: 28 }))
      .mockResolvedValueOnce(
        jsonResponse({ remainingToday: 27, links: { line: "https://line.me/ti/p/~nat.champa" } }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-m-1">
        <ContactCard
          itemId="item-m-1"
          seller={{ displayName: "ณัฐ ส.", avatarUrl: null, verified: true }}
        />
      </ItemViewerProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/วันนี้ดูช่องทางติดต่อได้อีก 28 ครั้ง/).length).toBeGreaterThanOrEqual(1);
    });
    await user.click(screen.getAllByRole("button", { name: "ดูช่องทางติดต่อ" })[0]!);

    const sheet = await screen.findByRole("dialog", { name: "ช่องทางติดต่อผู้ขาย" });
    expect(within(sheet).getByText("ณัฐ ส.")).toBeTruthy();
    expect(within(sheet).getByText("nat.champa")).toBeTruthy();
    expect(within(sheet).getByText(/ไม่รับประกันการซื้อขาย/)).toBeTruthy();
    expect(within(sheet).getByText("วันนี้ดูช่องทางติดต่อได้อีก 27 ครั้ง")).toBeTruthy();

    await user.click(within(sheet).getByRole("button", { name: "ปิด" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.click(screen.getByRole("button", { name: "ดูช่องทางติดต่อ" }));
    expect(await screen.findByRole("dialog", { name: "ช่องทางติดต่อผู้ขาย" })).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows the daily limit prompt with the quota from the rate limits and the hours left", async () => {
    const user = userEvent.setup();
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ state: "READY", remainingToday: 1 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "RATE_LIMITED" } }), {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "18000" },
        }),
      ) as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-limit-1">
        <ContactCard itemId="item-limit-1" />
      </ItemViewerProvider>,
    );

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: "ดูช่องทางติดต่อ" }).length).toBeGreaterThanOrEqual(1);
    });
    await user.click(screen.getAllByRole("button", { name: "ดูช่องทางติดต่อ" })[0]!);

    const prompt = await screen.findByRole("dialog", {
      name: `วันนี้ดูช่องทางติดต่อครบ ${RATE_LIMITS.contact.points} ครั้งแล้ว`,
    });
    expect(within(prompt).getByText(/ดูได้อีกครั้งใน อีก 5 ชั่วโมง/)).toBeTruthy();
    await user.click(within(prompt).getByRole("button", { name: "ตกลง" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the centred login prompt with a later button for guests", async () => {
    const user = userEvent.setup();
    globalThis.fetch = vi.fn() as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-guest-2">
        <ContactCard itemId="item-guest-2" />
      </ItemViewerProvider>,
    );

    await user.click(screen.getByRole("button", { name: "เข้าสู่ระบบเพื่อดูช่องทางติดต่อ" }));
    const prompt = screen.getByRole("dialog", { name: "เข้าสู่ระบบเพื่อดูช่องทางติดต่อ" });
    expect(within(prompt).getByText(/ใช้เวลาไม่ถึงนาที ไม่ต้องตั้งรหัสผ่าน/)).toBeTruthy();
    expect(
      within(prompt).getByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" }).getAttribute("href"),
    ).toContain("next=%2Fitems%2Fitem-guest-2");
    expect(within(prompt).queryByRole("button", { name: "ปิด" })).toBeNull();
    await user.click(within(prompt).getByRole("button", { name: "ไว้ทีหลัง" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows the report link under the safety notice for buyers but not for the seller", async () => {
    globalThis.fetch = vi.fn() as unknown as typeof fetch;
    const { unmount } = render(
      <ItemViewerProvider itemId="item-guest-3">
        <ContactCard itemId="item-guest-3" />
      </ItemViewerProvider>,
    );
    expect(screen.getByRole("button", { name: "รายงานประกาศนี้" })).toBeTruthy();
    unmount();

    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn(async () =>
      jsonResponse({ state: "OWNER", links: { line: "https://line.me/ti/p/~nat.champa" } }),
    ) as unknown as typeof fetch;
    render(
      <ItemViewerProvider itemId="item-own-2">
        <ContactCard itemId="item-own-2" />
      </ItemViewerProvider>,
    );
    await waitFor(() => {
      expect(screen.getByRole("heading", { name: "ช่องทางติดต่อของคุณ" })).toBeTruthy();
    });
    expect(screen.queryByRole("button", { name: "รายงานประกาศนี้" })).toBeNull();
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

  it("reveals contacts via POST, retries failed contact-state load via GET, and handles 401/POLICY_ACK_REQUIRED", async () => {
    const user = userEvent.setup();
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR" } }), {
          status: 500,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ state: "READY", remainingToday: 12 }))
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "POLICY_ACK_REQUIRED" } }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-retry-1">
        <ContactCard itemId="item-retry-1" />
      </ItemViewerProvider>,
    );

    const retryBtns = await screen.findAllByRole("button", { name: "ลองใหม่" });
    await user.click(retryBtns[0]!);

    await waitFor(() => {
      expect(screen.getAllByText(/วันนี้ดูช่องทางติดต่อได้อีก 12 ครั้ง/).length).toBeGreaterThanOrEqual(1);
    });
    expect(String(fetchMock.mock.calls[1]![0])).toBe("/api/items/item-retry-1/contact-state");

    await user.click(screen.getAllByRole("button", { name: "ดูช่องทางติดต่อ" })[0]!);
    expect(fetchMock.mock.calls[2]![1]).toMatchObject({ method: "POST" });

    await waitFor(() => {
      expect(screen.getAllByRole("link", { name: "ยอมรับข้อตกลงและนโยบาย" })[0]!.getAttribute("href")).toBe(
        "/welcome?next=%2Fitems%2Fitem-retry-1",
      );
    });

    cleanup();
    resetHeaderProfileTestState();
    globalThis.fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 })) as unknown as typeof fetch;
    render(
      <ItemViewerProvider itemId="item-expired-1">
        <ContactCard itemId="item-expired-1" />
      </ItemViewerProvider>,
    );
    await waitFor(() => {
      expect(screen.getByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" })).toBeTruthy();
    });
  });

  it("clears owner actions/contacts immediately on logout and recovers cleanly if endListingAction rejects", async () => {
    const user = userEvent.setup();
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    vi.mocked(endListingAction).mockRejectedValueOnce(new Error("RPC error"));
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      jsonResponse({ state: "OWNER", links: { line: "owner_line" } }),
    ) as unknown as typeof fetch;

    render(
      <ItemViewerProvider itemId="item-owner-1">
        <ReportDesktopButton />
        <ContactCard itemId="item-owner-1" />
      </ItemViewerProvider>,
    );

    const soldButtons = await screen.findAllByRole("button", { name: "ขายแล้ว" });
    expect(screen.queryByRole("button", { name: "รายงาน" })).toBeNull();

    await user.click(soldButtons[0]!);
    const confirmDialog = await screen.findByRole("alertdialog");
    await user.click(within(confirmDialog).getByRole("button", { name: "ขายแล้ว" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(screen.getAllByRole("alert")[0]!.textContent).toContain(
        myListingsErrorCopy("OFFLINE", { action: "end" }),
      );
    });
    expect(
      screen
        .getAllByRole("button", { name: "ขายแล้ว" })
        .every((b) => !(b as HTMLButtonElement).disabled),
    ).toBe(true);

    // Signing out must immediately remove stale owner actions/contacts and restore guest UI.
    await act(async () => {
      clearHeaderProfile();
    });
    expect(screen.queryAllByRole("button", { name: "ขายแล้ว" })).toHaveLength(0);
    expect(screen.getByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "รายงาน" })).toBeTruthy();
  });

  it("opens ReportFlow in StrictMode on ?report=1 while preserving window.history.state", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn().mockImplementation(async () =>
      jsonResponse({ state: "READY", remainingToday: 10 }),
    ) as unknown as typeof fetch;

    const savedState = { tree: "next-state" };
    window.history.replaceState(savedState, "", "/items/item-report-strict?report=1");

    render(
      <StrictMode>
        <ItemViewerProvider itemId="item-report-strict">
          <ContactCard itemId="item-report-strict" />
        </ItemViewerProvider>
      </StrictMode>,
    );

    expect(await screen.findByRole("dialog", { name: "รายงานประกาศ" })).toBeTruthy();
    expect(window.location.search).toBe("");
    expect(window.history.state).toEqual(savedState);
    window.history.replaceState(null, "", "/");
  });
});
