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

describe("GET /api/me", () => {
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

  it("returns 401 and clears cookies when session cookie is missing", async () => {
    const req = new NextRequest("http://localhost:3000/api/me");
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(SESSION_COOKIE_NAME);
    expect(cookiesHeader).toContain(SIGNED_IN_HINT_COOKIE_NAME);
  });

  it("returns only non-PII displayName, avatarUrl, and unreadNotifications with no-store", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "user-1",
          role: "USER",
          email: "nat.s@student.chula.ac.th",
          displayName: "ณัฐ สมใจ",
          profile: {
            publicName: "ณัฐ ส.",
            customName: "พี่นัท",
            avatarUrl: "http://img.localhost:3902/avatars/u/1",
            defaultDormBuildingId: 1,
            defaultContactLinks: null,
            isChulaVerified: true,
          },
          quota: { live: 1, max: 5 },
          dataExport: { left: 3, max: 3, retryAfterSec: null },
          unreadNotifications: 3,
          needsPolicyAck: false,
          ackedPolicyVersions: { tos: "1", privacy: "1" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json).toEqual({
      displayName: "พี่นัท",
      avatarUrl: "http://img.localhost:3902/avatars/u/1",
      unreadNotifications: 3,
    });
    expect(JSON.stringify(json)).not.toContain("student.chula.ac.th");
  });

  it("defaults unreadNotifications to 0 when upstream /v1/me omits it", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          id: "user-1",
          role: "USER",
          email: "nat.s@student.chula.ac.th",
          displayName: "ณัฐ สมใจ",
          profile: {
            publicName: "ณัฐ ส.",
            customName: null,
            avatarUrl: null,
            defaultDormBuildingId: 1,
            defaultContactLinks: null,
            isChulaVerified: true,
          },
          quota: { live: 0, max: 5 },
          dataExport: { left: 3, max: 3, retryAfterSec: null },
          needsPolicyAck: false,
          ackedPolicyVersions: { tos: "1", privacy: "1" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      displayName: "ณัฐ ส.",
      avatarUrl: null,
      unreadNotifications: 0,
    });
  });

  it("clears cookies when upstream API returns 401", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "expired-sess");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Expired" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me");
    const res = await GET(req);
    expect(res.status).toBe(401);
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(SESSION_COOKIE_NAME);
    expect(cookiesHeader).toContain(SIGNED_IN_HINT_COOKIE_NAME);
  });
});
