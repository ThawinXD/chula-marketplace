import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetHeaderProfileTestState } from "@/lib/header-profile";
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

describe("SiteHeader", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetHeaderProfileTestState();
    navState.pathname = "/";
    navState.search = "";
    navState.push.mockReset();
    navState.refresh.mockReset();
    vi.spyOn(document, "cookie", "get").mockReturnValue("");
  });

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
});
