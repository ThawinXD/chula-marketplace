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

describe("GET /api/me/export", () => {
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

  it("rejects requests without Sec-Fetch-Site: same-origin before touching the API", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    for (const headerValue of [undefined, "cross-site", "none", "same-site"]) {
      const headers = new Headers();
      if (headerValue) headers.set("sec-fetch-site", headerValue);
      const req = new NextRequest("http://localhost:3000/api/me/export", { headers });
      const res = await GET(req);
      expect(res.status).toBe(403);
      expect(res.headers.get("cache-control")).toBe("no-store");
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns 401 and clears session cookies when no session cookie is present", async () => {
    const req = new NextRequest("http://localhost:3000/api/me/export", {
      headers: { "sec-fetch-site": "same-origin" },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
    const setCookies = res.headers.getSetCookie().join(";");
    expect(setCookies).toContain(SESSION_COOKIE_NAME);
    expect(setCookies).toContain(SIGNED_IN_HINT_COOKIE_NAME);
  });

  it("streams downloadable JSON export with attachment header and no-store when authorized", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-tok-1");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ generatedAt: "2026-12-15T00:00:00Z", listings: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me/export", {
      headers: { "sec-fetch-site": "same-origin" },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-disposition")).toMatch(
      /^attachment; filename="talad-hor-data-\d{4}-\d{2}-\d{2}\.json"$/,
    );
    const body = await res.json();
    expect(body).toEqual({ generatedAt: "2026-12-15T00:00:00Z", listings: [] });
  });

  it("forwards 429 RATE_LIMITED with Retry-After header", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-tok-1");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "RATE_LIMITED", message: "Too many exports" } }), {
        status: 429,
        headers: { "Content-Type": "application/json", "Retry-After": "7200" },
      }),
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me/export", {
      headers: { "sec-fetch-site": "same-origin" },
    });
    const res = await GET(req);
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBe("7200");
    const json = await res.json();
    expect(json.error.code).toBe("RATE_LIMITED");
    expect(json.retryAfterSec).toBe(7200);
  });
});
