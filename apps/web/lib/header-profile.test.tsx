import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearHeaderProfile,
  resetHeaderProfileTestState,
  revalidateAfterNavigation,
  setHeaderProfile,
  setUnreadNotifications,
  useHeaderProfile,
  useSignedInHint,
} from "@/lib/header-profile";

function SignedInProbe() {
  const signedIn = useSignedInHint();
  return <span data-testid="signed-in">{String(signedIn)}</span>;
}

function HeaderProfileProbe() {
  const { signedIn, headerProfile, unreadNotifications } = useHeaderProfile();
  return (
    <div>
      <span data-testid="signed-in">{String(signedIn)}</span>
      <span data-testid="display-name">{headerProfile?.displayName ?? "none"}</span>
      <span data-testid="unread">{String(unreadNotifications)}</span>
    </div>
  );
}

describe("header-profile auth sync", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetHeaderProfileTestState();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    resetHeaderProfileTestState();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("forces signed-out state when /api/me returns 401", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn().mockResolvedValueOnce(
      new Response(null, { status: 401 }),
    ) as unknown as typeof fetch;

    render(<HeaderProfileProbe />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("signed-in").textContent).toBe("false");
    expect(screen.getByTestId("display-name").textContent).toBe("none");
  });

  it("clears stale auth state when another tab broadcasts sign-out via storage", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ displayName: "ณัฐ", avatarUrl: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ) as unknown as typeof fetch;

    render(<HeaderProfileProbe />);

    await waitFor(() => {
      expect(screen.getByTestId("signed-in").textContent).toBe("true");
      expect(screen.getByTestId("display-name").textContent).toBe("ณัฐ");
    });

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "chula-mp:auth-sync",
          newValue: JSON.stringify({ kind: "out", at: Date.now() }),
        }),
      );
    });

    expect(screen.getByTestId("signed-in").textContent).toBe("false");
    expect(screen.getByTestId("display-name").textContent).toBe("none");
  });

  it("clears clientForcedSignedOut when cookie vanishes on tab focus and detects subsequent login", async () => {
    let cookieValue = "__Host-signed-in=1";
    vi.spyOn(document, "cookie", "get").mockImplementation(() => cookieValue);

    render(<SignedInProbe />);
    expect(screen.getByTestId("signed-in").textContent).toBe("true");

    await act(async () => {
      clearHeaderProfile();
    });
    expect(screen.getByTestId("signed-in").textContent).toBe("false");

    // Cookie genuinely expired/removed in browser, user focuses tab, then logs in again.
    cookieValue = "";
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.getByTestId("signed-in").textContent).toBe("false");

    cookieValue = "__Host-signed-in=1";
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
    });
    expect(screen.getByTestId("signed-in").textContent).toBe("true");
  });

  it("accepts cross-tab login sync event even if forced signed-out locally while stale cookie lingered", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    globalThis.fetch = vi.fn().mockImplementation(
      async () =>
        new Response(JSON.stringify({ displayName: "ใหม่", avatarUrl: null }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ) as unknown as typeof fetch;

    render(<HeaderProfileProbe />);
    await waitFor(() => {
      expect(screen.getByTestId("display-name").textContent).toBe("ใหม่");
    });
    await act(async () => {
      clearHeaderProfile();
    });
    expect(screen.getByTestId("signed-in").textContent).toBe("false");

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "chula-mp:auth-sync",
          newValue: JSON.stringify({ kind: "in", at: Date.now() }),
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByTestId("signed-in").textContent).toBe("true");
      expect(screen.getByTestId("display-name").textContent).toBe("ใหม่");
    });
  });
});

describe("header-profile unread notifications", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    resetHeaderProfileTestState();
    window.localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    resetHeaderProfileTestState();
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("loads unread count from /api/me, preserves it across setHeaderProfile, and resets to 0 on sign-out, 401, and cross-tab sign-out", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 4 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<HeaderProfileProbe />);
    await waitFor(() => {
      expect(screen.getByTestId("unread").textContent).toBe("4");
    });

    await act(async () => {
      setHeaderProfile({ displayName: "ชื่อใหม่", avatarUrl: null });
    });
    expect(screen.getByTestId("display-name").textContent).toBe("ชื่อใหม่");
    expect(screen.getByTestId("unread").textContent).toBe("4");

    await act(async () => {
      clearHeaderProfile();
    });
    expect(screen.getByTestId("unread").textContent).toBe("0");

    // Cross-tab sign-out resets unread back to 0
    await act(async () => {
      setHeaderProfile({ displayName: "ณัฐ", avatarUrl: null });
      setUnreadNotifications(2);
    });
    expect(screen.getByTestId("unread").textContent).toBe("2");
    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "chula-mp:auth-sync",
          newValue: JSON.stringify({ kind: "out", at: Date.now() }),
        }),
      );
    });
    expect(screen.getByTestId("unread").textContent).toBe("0");

    // 401 on revalidate resets unread back to 0
    await act(async () => {
      setHeaderProfile({ displayName: "ณัฐ", avatarUrl: null });
      setUnreadNotifications(5);
    });
    expect(screen.getByTestId("unread").textContent).toBe("5");
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000);
    await act(async () => {
      revalidateAfterNavigation();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("unread").textContent).toBe("0");
  });

  it("ignores a stale /api/me unread count when setUnreadNotifications ran while it was in flight", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    let resolveFirst!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(new Promise<Response>((r) => (resolveFirst = r)))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 2 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<HeaderProfileProbe />);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      setUnreadNotifications(0);
    });

    await act(async () => {
      resolveFirst(
        new Response(
          JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 3 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("display-name").textContent).toBe("ณัฐ");
    expect(screen.getByTestId("unread").textContent).toBe("0");

    // Next request's count is applied
    vi.useFakeTimers();
    vi.advanceTimersByTime(60_000);
    await act(async () => {
      revalidateAfterNavigation();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByTestId("unread").textContent).toBe("2");
  });

  it("throttles revalidateAfterNavigation to 60s (even on failure) while keeping 5s focus refresh", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-24T12:00:00.000Z"));
    let cookieValue = "";
    vi.spyOn(document, "cookie", "get").mockImplementation(() => cookieValue);
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    // Signed out: does nothing
    revalidateAfterNavigation();
    expect(fetchMock).not.toHaveBeenCalled();

    // Signed in, before first load: does nothing
    cookieValue = "__Host-signed-in=1";
    revalidateAfterNavigation();
    expect(fetchMock).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 3 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    render(<HeaderProfileProbe />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("unread").textContent).toBe("3");

    // Within 60s: does nothing
    vi.advanceTimersByTime(59_999);
    revalidateAfterNavigation();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // At 60s: sends one request which fails -> old count stays and cooldown restarts for 60s
    vi.advanceTimersByTime(1);
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 503 }));
    await act(async () => {
      revalidateAfterNavigation();
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("unread").textContent).toBe("3");

    vi.advanceTimersByTime(59_999);
    revalidateAfterNavigation();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    // Focus refresh still uses the 5s window after lastValidatedAt
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 1 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId("unread").textContent).toBe("1");

    // Only 5s later, focus refreshes again (not blocked by 60s navigation interval)
    vi.advanceTimersByTime(5_000);
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 0 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(screen.getByTestId("unread").textContent).toBe("0");
  });

  it("reloads once without broadcasting back when another tab signs in, keeping the old count meanwhile", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    const profile = (unreadNotifications: number) =>
      new Response(JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    let resolveReload!: (res: Response) => void;
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(profile(3))
      .mockReturnValueOnce(new Promise<Response>((r) => (resolveReload = r)));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<HeaderProfileProbe />);
    await waitFor(() => {
      expect(screen.getByTestId("unread").textContent).toBe("3");
    });
    // This tab's own first load tells the other tabs once.
    expect(window.localStorage.getItem("chula-mp:auth-sync")).toContain('"in"');
    window.localStorage.clear();

    await act(async () => {
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: "chula-mp:auth-sync",
          newValue: JSON.stringify({ kind: "in", at: Date.now() }),
        }),
      );
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("unread").textContent).toBe("3");

    await act(async () => {
      resolveReload(profile(1));
    });
    await waitFor(() => {
      expect(screen.getByTestId("unread").textContent).toBe("1");
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(window.localStorage.getItem("chula-mp:auth-sync")).toBeNull();
  });

  it("does not wipe cached profile or unread count when a second consumer hydrates after /api/me resolved", async () => {
    vi.spyOn(document, "cookie", "get").mockReturnValue("__Host-signed-in=1");
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ displayName: "ณัฐ", avatarUrl: null, unreadNotifications: 3 }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<HeaderProfileProbe />);
    await waitFor(() => {
      expect(screen.getByTestId("display-name").textContent).toBe("ณัฐ");
      expect(screen.getByTestId("unread").textContent).toBe("3");
    });

    const container = document.createElement("div");
    container.innerHTML = renderToString(<HeaderProfileProbe />);
    document.body.appendChild(container);
    const mounted: { root: ReturnType<typeof hydrateRoot> | null } = { root: null };
    try {
      await act(async () => {
        mounted.root = hydrateRoot(container, <HeaderProfileProbe />);
        await Promise.resolve();
        await Promise.resolve();
      });

      const signedIns = screen.getAllByTestId("signed-in").map((el) => el.textContent);
      const displayNames = screen.getAllByTestId("display-name").map((el) => el.textContent);
      const unreads = screen.getAllByTestId("unread").map((el) => el.textContent);
      expect(signedIns).toEqual(["true", "true"]);
      expect(displayNames).toEqual(["ณัฐ", "ณัฐ"]);
      expect(unreads).toEqual(["3", "3"]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    } finally {
      if (mounted.root) {
        const root = mounted.root;
        await act(async () => {
          root.unmount();
        });
      }
      container.remove();
    }
  });
});
