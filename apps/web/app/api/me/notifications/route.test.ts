import type { NotificationItem } from "@chula-marketplace/shared";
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

const notice: NotificationItem = {
  id: "11111111-1111-4111-8111-111111111111",
  kind: "LISTING_EXPIRED",
  itemId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  itemTitle: "หนังสือแคลคูลัส 1 พร้อมเฉลย",
  itemPhase: "GRACE",
  renewUntil: "2026-12-27T07:30:00.000Z",
  removalReason: null,
  createdAt: "2026-12-24T10:00:00.000Z",
  read: false,
};

describe("GET /api/me/notifications", () => {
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

  it("returns 401 and clears cookies when the session cookie is missing", async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me/notifications");
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(SESSION_COOKIE_NAME);
    expect(cookiesHeader).toContain(SIGNED_IN_HINT_COOKIE_NAME);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("returns the notices and the server time, uncached", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ notifications: [notice], unread: 1 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me/notifications");
    const res = await GET(req);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json.notifications).toEqual([notice]);
    expect(Number.isNaN(Date.parse(json.nowIso))).toBe(false);
    expect(Object.keys(json).sort()).toEqual(["notifications", "nowIso"]);
  });

  it("clears cookies when the API answers 401", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "expired-sess");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Expired" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me/notifications");
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(SESSION_COOKIE_NAME);
    expect(cookiesHeader).toContain(SIGNED_IN_HINT_COOKIE_NAME);
  });

  it("returns 503 OFFLINE when the API is unreachable", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    globalThis.fetch = vi
      .fn()
      .mockRejectedValue(new Error("connect ECONNREFUSED")) as unknown as typeof fetch;

    const req = new NextRequest("http://localhost:3000/api/me/notifications");
    const res = await GET(req);
    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const json = await res.json();
    expect(json.error.code).toBe("OFFLINE");
  });
});
