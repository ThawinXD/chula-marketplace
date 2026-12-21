import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME, SIGNED_IN_HINT_COOKIE_NAME } from "@/lib/cookies";
import { resetServerEnvCache } from "@/lib/env";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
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

function makeContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("POST /api/items/[id]/contact", () => {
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

  it("rejects cross-site or originless POST requests with 403", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const noHeaders = await POST(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_ID}/contact`, { method: "POST" }),
      makeContext(ITEM_ID),
    );
    expect(noHeaders.status).toBe(403);
    expect(noHeaders.headers.get("cache-control")).toBe("no-store");

    const crossSite = await POST(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_ID}/contact`, {
        method: "POST",
        headers: { "sec-fetch-site": "cross-site", origin: "http://localhost:3000" },
      }),
      makeContext(ITEM_ID),
    );
    expect(crossSite.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects non-UUID item IDs with 400 without upstream call", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      new NextRequest("http://localhost:3000/api/items/bad-id/contact", {
        method: "POST",
        headers: { "sec-fetch-site": "same-origin" },
      }),
      makeContext("bad-id"),
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error.code).toBe("VALIDATION_FAILED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts matching Origin header fallback when Sec-Fetch-Site is absent and clears cookies on 401", async () => {
    const missingCookieRes = await POST(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_ID}/contact`, {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
      makeContext(ITEM_ID),
    );
    expect(missingCookieRes.status).toBe(401);
    const cookieHeader = missingCookieRes.headers.getSetCookie().join(";");
    expect(cookieHeader).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(cookieHeader).toContain(`${SIGNED_IN_HINT_COOKIE_NAME}=;`);
  });

  it("forwards authenticated reveal request with no-store", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    const payload = { remainingToday: 27, links: { line: "https://line.me/ti/p/~cu" } };
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = fetchMock;

    const res = await POST(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_ID}/contact`, {
        method: "POST",
        headers: { "sec-fetch-site": "same-origin" },
      }),
      makeContext(ITEM_ID),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual(payload);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(
      `http://127.0.0.1:8080/v1/items/${ITEM_ID}/contact`,
    );
  });
});
