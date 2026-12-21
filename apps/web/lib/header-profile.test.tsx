import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearHeaderProfile, resetHeaderProfileTestState } from "@/lib/header-profile";
import { useHeaderProfile, useSignedInHint } from "./header-profile";

function SignedInProbe() {
  const signedIn = useSignedInHint();
  return <span data-testid="signed-in">{String(signedIn)}</span>;
}

function HeaderProfileProbe() {
  const { signedIn, headerProfile } = useHeaderProfile();
  return (
    <div>
      <span data-testid="signed-in">{String(signedIn)}</span>
      <span data-testid="display-name">{headerProfile?.displayName ?? "none"}</span>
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
