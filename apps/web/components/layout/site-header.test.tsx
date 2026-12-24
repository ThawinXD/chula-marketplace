import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHeaderProfileTestState, setHeaderProfile, setUnreadNotifications } from "@/lib/header-profile";
import { StatusProvider } from "./status-provider";

const navState = vi.hoisted(() => ({
  pathname: "/",
  search: "",
  push: vi.fn(),
  refresh: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: navState.push, refresh: navState.refresh }),
  usePathname: () => navState.pathname,
  useSearchParams: () => new URLSearchParams(navState.search),
}));

vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    unoptimized,
    ...rest
  }: {
    src: string;
    alt: string;
    unoptimized?: boolean;
  }) => (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} data-unoptimized={unoptimized ? "true" : undefined} {...rest} />
  ),
}));

import { SiteHeader } from "./site-header";

beforeEach(() => {
  resetHeaderProfileTestState();
  navState.pathname = "/";
  navState.search = "";
  navState.push.mockReset();
  navState.refresh.mockReset();
  vi.spyOn(document, "cookie", "get").mockReturnValue("");
});

describe("SiteHeader", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("shows sign-in button and does not fetch /api/me for guests", () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    render(<SiteHeader />);
    expect(screen.getByRole("link", { name: "เข้าสู่ระบบ" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /^การแจ้งเตือน/ })).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("fetches /api/me and renders uploaded avatar image when signed in", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          displayName: "พี่นัท",
          avatarUrl: "http://img.localhost:3902/avatars/u/1",
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    render(<SiteHeader />);

    await waitFor(() => {
      const img = screen.getByRole("img", { name: "พี่นัท" }) as HTMLImageElement;
      expect(img.src).toBe("http://img.localhost:3902/avatars/u/1");
    });
  });

  it("falls back to display-name initial in Avatar when avatarUrl is null", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          displayName: "ณัฐ ส.",
          avatarUrl: null,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    render(<SiteHeader />);

    await waitFor(() => {
      const accountLink = screen.getByRole("link", { name: "บัญชีของฉัน (ณัฐ ส.)" });
      expect(accountLink.textContent).toContain("ณ");
    });

    const bell = screen.getByRole("link", { name: "การแจ้งเตือน" });
    const accountLink = screen.getByRole("link", { name: "บัญชีของฉัน (ณัฐ ส.)" });
    expect(bell.getAttribute("href")).toBe("/me/notifications");
    expect(bell.compareDocumentPosition(accountLink) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("keeps desktop-only header buttons hidden on mobile without conflicting inline-flex base class", () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ displayName: "Test", avatarUrl: null }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    render(<SiteHeader />);

    const sellLink = screen.getByRole("link", { name: "ลงขาย" });
    const myListingsLink = screen.getByRole("link", { name: "ประกาศของฉัน" });
    for (const el of [sellLink, myListingsLink]) {
      const tokens = el.className.split(/\s+/);
      expect(tokens).toContain("hidden");
      expect(tokens).toContain("md:inline-flex");
      expect(tokens).not.toContain("inline-flex");
    }
  });
});

describe("SiteHeader route sync and search-disabled display", () => {
  afterEach(cleanup);

  it("clears unsubmitted typed text on route navigation and clears displayed value when search is disabled", () => {
    const { rerender } = render(<SiteHeader />);
    const input = screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "คำที่ยังไม่ได้ส่ง" } });
    expect(input.value).toBe("คำที่ยังไม่ได้ส่ง");

    navState.pathname = "/c/books";
    navState.search = "";
    rerender(<SiteHeader />);
    expect((screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement).value).toBe("");

    navState.pathname = "/search";
    navState.search = "q=พัดลม";
    rerender(<SiteHeader initialQuery="พัดลม" />);
    expect((screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement).value).toBe("พัดลม");

    rerender(
      <StatusProvider maintenanceBanner="ปิดปรับปรุงชั่วคราว">
        <SiteHeader initialQuery="พัดลม" />
      </StatusProvider>,
    );
    const disabledInput = screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement;
    expect(disabledInput.disabled).toBe(true);
    expect(disabledInput.value).toBe("");
  });

  it("clears stale query when React <Activity> re-activates or when clearing /search before initialQuery updates", () => {
    const { rerender } = render(
      <Activity mode="visible">
        <SiteHeader />
      </Activity>,
    );
    const homeInput = screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement;
    fireEvent.change(homeInput, { target: { value: "พัดลม" } });
    expect(homeInput.value).toBe("พัดลม");

    // Simulate navigating away (home route hidden in <Activity>) and returning after clearing search
    rerender(
      <Activity mode="hidden">
        <SiteHeader />
      </Activity>,
    );
    rerender(
      <Activity mode="visible">
        <SiteHeader />
      </Activity>,
    );
    expect((screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement).value).toBe("");

    // Simulate clicking X while /search still holds stale initialQuery prop during navigation to /
    navState.pathname = "/search";
    navState.search = "q=%E0%B8%9E%E0%B8%B1%E0%B8%94%E0%B8%A5%E0%B8%A1";
    rerender(<SiteHeader initialQuery="พัดลม" />);
    expect((screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement).value).toBe("พัดลม");

    navState.pathname = "/";
    navState.search = "";
    rerender(<SiteHeader initialQuery="พัดลม" />);
    expect((screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement).value).toBe("");
  });

  it("revalidates header profile on pathname change only, not on query-only changes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:00:00.000Z"));
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    setHeaderProfile({ displayName: "ณัฐ", avatarUrl: null });
    setUnreadNotifications(2);
    const fetchSpy = vi.fn().mockImplementation(
      async () =>
        new Response(
          JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 0 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
    );
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const { rerender } = render(<SiteHeader />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    vi.advanceTimersByTime(60_000);
    fetchSpy.mockClear();

    // Query-only change does NOT trigger revalidation
    navState.search = "q=พัดลม";
    rerender(<SiteHeader />);
    expect(fetchSpy).not.toHaveBeenCalled();

    // Pathname change triggers revalidation
    navState.pathname = "/c/books";
    rerender(<SiteHeader />);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    vi.useRealTimers();
  });
});
