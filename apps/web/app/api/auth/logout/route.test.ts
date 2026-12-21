import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME, SIGNED_IN_HINT_COOKIE_NAME } from "@/lib/cookies";
import { resetServerEnvCache } from "@/lib/env";

const cookieMap = new Map<string, string>();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get(name: string) {
      const value = cookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
  }),
}));

import { POST } from "./route";

describe("POST /api/auth/logout", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    cookieMap.clear();
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    process.env.OAUTH_COOKIE_SECRET = "0123456789abcdef0123456789abcdef";
    process.env.NEXT_PUBLIC_WEB_BASE_URL = "http://localhost:3000";
    resetServerEnvCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("blocks cross-site logout CSRF attempts with 403 and leaves cookies untouched", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      new NextRequest("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: { "sec-fetch-site": "cross-site" },
      }),
    );
    expect(res.status).toBe(403);
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("revokes upstream session and clears cookies on same-origin POST", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(null, { status: 204 }));
    globalThis.fetch = fetchMock;

    const res = await POST(
      new NextRequest("http://localhost:3000/api/auth/logout", {
        method: "POST",
        headers: { "sec-fetch-site": "same-origin" },
      }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true });
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(cookiesHeader).toContain(`${SIGNED_IN_HINT_COOKIE_NAME}=;`);
    expect(String(fetchMock.mock.calls[0]![0])).toBe("http://127.0.0.1:8080/v1/auth/logout");
  });
});
