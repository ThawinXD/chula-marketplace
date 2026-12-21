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

import { GET } from "./route";

describe("GET /api/auth/clear", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    cookieMap.clear();
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    process.env.OAUTH_COOKIE_SECRET = "0123456789abcdef0123456789abcdef";
    process.env.NEXT_PUBLIC_WEB_BASE_URL = "https://marketplace.cu.test";
    resetServerEnvCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("does not clear cookies when session is valid according to fetchMe", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ id: "u1", role: "USER" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const res = await GET(new NextRequest("http://evil.internal/api/auth/clear?next=%2Fsell"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://marketplace.cu.test/sell");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie()).toEqual([]);
  });

  it("clears cookies and redirects to /login when session cookie is invalid (401)", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-revoked");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Invalid" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const res = await GET(new NextRequest("https://marketplace.cu.test/api/auth/clear?next=%2Fsell"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://marketplace.cu.test/login?error=UNAUTHENTICATED&next=%2Fsell",
    );
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(cookiesHeader).toContain(`${SIGNED_IN_HINT_COOKIE_NAME}=;`);
  });

  it("redirects with OFFLINE without clearing cookies on transient API errors", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "INTERNAL_ERROR", message: "Down" } }), {
        status: 503,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const res = await GET(new NextRequest("https://marketplace.cu.test/api/auth/clear?next=%2Fsell"));
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "https://marketplace.cu.test/login?error=OFFLINE&next=%2Fsell",
    );
    expect(res.headers.getSetCookie()).toEqual([]);
  });
});
