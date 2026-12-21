import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME, SIGNED_IN_HINT_COOKIE_NAME } from "@/lib/cookies";
import { resetServerEnvCache } from "@/lib/env";

const ITEM_1_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_42_ID = "22222222-2222-4222-8222-222222222222";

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

function makeContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

function sameOriginReq(id: string, extraHeaders: Record<string, string> = {}) {
  return new NextRequest(`http://localhost:3000/api/items/${id}/contact-state`, {
    headers: {
      "sec-fetch-site": "same-origin",
      ...extraHeaders,
    },
  });
}

describe("GET /api/items/[id]/contact-state", () => {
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

  it("returns 403 FORBIDDEN when Sec-Fetch-Site is missing or cross-site", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const missingHeaderRes = await GET(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_1_ID}/contact-state`),
      makeContext(ITEM_1_ID),
    );
    expect(missingHeaderRes.status).toBe(403);
    expect(missingHeaderRes.headers.get("cache-control")).toBe("no-store");
    expect((await missingHeaderRes.json()).error.code).toBe("FORBIDDEN");

    const crossSiteRes = await GET(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_1_ID}/contact-state`, {
        headers: { "sec-fetch-site": "cross-site" },
      }),
      makeContext(ITEM_1_ID),
    );
    expect(crossSiteRes.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 400 VALIDATION_FAILED without hitting upstream for non-UUID item IDs", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await GET(sameOriginReq("not-a-uuid"), makeContext("not-a-uuid"));
    expect(res.status).toBe(400);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect((await res.json()).error.code).toBe("VALIDATION_FAILED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 401 and clears both session cookies when session cookie is missing", async () => {
    const req = sameOriginReq(ITEM_1_ID);
    const res = await GET(req, makeContext(ITEM_1_ID));

    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(cookiesHeader).toContain(`${SIGNED_IN_HINT_COOKIE_NAME}=;`);
    expect(cookiesHeader).toContain("Max-Age=0");
  });

  it("forwards authenticated contact state with no-store when upstream succeeds", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const payload = {
      revealed: true,
      isOwner: false,
      contactLinks: { lineId: "cu_seller" },
      contactNote: "นัดรับใต้ตึกจำปี",
    };

    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const req = sameOriginReq(ITEM_42_ID, {
      "x-forwarded-for": "203.0.113.10",
      "user-agent": "PlaywrightTest/1.0",
    });
    const res = await GET(req, makeContext(ITEM_42_ID));

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie()).toEqual([]);
    expect(await res.json()).toEqual(payload);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as unknown as [URL | string, RequestInit];
    expect(String(calledUrl)).toBe(`http://127.0.0.1:8080/v1/items/${ITEM_42_ID}/contact-state`);
    const headers = new Headers(calledInit.headers);
    expect(headers.get("authorization")).toBe("Session sess-valid");
    expect(headers.get("x-internal-token")).toBe("test-internal-token");
    expect(headers.get("x-client-ip")).toBe("203.0.113.10");
    expect(headers.get("x-client-ua")).toBe("PlaywrightTest/1.0");
  });

  it("clears both session cookies when upstream API responds with 401", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-revoked");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Session expired" } }),
        { status: 401, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const req = sameOriginReq(ITEM_1_ID);
    const res = await GET(req, makeContext(ITEM_1_ID));

    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookiesHeader = res.headers.getSetCookie().join(";");
    expect(cookiesHeader).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(cookiesHeader).toContain(`${SIGNED_IN_HINT_COOKIE_NAME}=;`);
    expect(cookiesHeader).toContain("Max-Age=0");
  });

  it("preserves status and retryAfterSec on 429 without clearing session cookies", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({ error: { code: "RATE_LIMITED", message: "Too many requests" } }),
        {
          status: 429,
          headers: {
            "Content-Type": "application/json",
            "Retry-After": "1800",
          },
        },
      ),
    ) as unknown as typeof fetch;

    const req = sameOriginReq(ITEM_1_ID);
    const res = await GET(req, makeContext(ITEM_1_ID));

    expect(res.status).toBe(429);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie()).toEqual([]);
    const json = await res.json();
    expect(json.error.code).toBe("RATE_LIMITED");
    expect(json.retryAfterSec).toBe(1800);
  });

  it("returns 403 without clearing session cookies on policy or Chula gate error", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-non-chula");
    globalThis.fetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          error: { code: "CHULA_ACCOUNT_REQUIRED", message: "Chula account required" },
        }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const req = sameOriginReq(ITEM_1_ID);
    const res = await GET(req, makeContext(ITEM_1_ID));

    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie()).toEqual([]);
    expect((await res.json()).error.code).toBe("CHULA_ACCOUNT_REQUIRED");
  });

  it("returns 503 OFFLINE with no-store when upstream network fails", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    globalThis.fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;

    const req = sameOriginReq(ITEM_1_ID);
    const res = await GET(req, makeContext(ITEM_1_ID));

    expect(res.status).toBe(503);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.getSetCookie()).toEqual([]);
    expect((await res.json()).error.code).toBe("OFFLINE");
  });
});
