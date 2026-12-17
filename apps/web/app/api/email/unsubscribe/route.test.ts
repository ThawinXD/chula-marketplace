import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import { GET, POST } from "./route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";
const QUERY = `u=${USER_ID}&c=expiry&t=${TOKEN}`;

function oneClick(query: string): NextRequest {
  return new NextRequest(`http://localhost:3000/api/email/unsubscribe?${query}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      // A mail provider, not the site: no Origin of ours, no cookies.
      Origin: "https://mail.example.com",
    },
    body: "List-Unsubscribe=One-Click",
  });
}

describe("/api/email/unsubscribe", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    resetServerEnvCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("POST with the one-click body unsubscribes and returns 200 no-store", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const res = await POST(oneClick(QUERY));
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("");

    const [url, init] = mockFetch.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe("http://127.0.0.1:8080/v1/email/unsubscribe");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual({ userId: USER_ID, category: "expiry", token: TOKEN });
    expect((init.headers as Headers).get("Authorization")).toBeNull();
  });

  it("POST with missing or malformed parameters returns 400 without calling the API", async () => {
    const mockFetch = vi.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    expect((await POST(oneClick(`u=${USER_ID}&c=expiry`))).status).toBe(400);
    expect((await POST(oneClick(`u=not-a-uuid&c=expiry&t=${TOKEN}`))).status).toBe(400);
    expect((await POST(oneClick(`u=${USER_ID}&c=marketing&t=${TOKEN}`))).status).toBe(400);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("passes a 403 for a bad token through", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "FORBIDDEN", message: "Bad token" } }), { status: 403 }),
    ) as unknown as typeof fetch;

    const res = await POST(oneClick(QUERY));
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("returns 503 when the API is unreachable", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("fetch failed")) as unknown as typeof fetch;
    expect((await POST(oneClick(QUERY))).status).toBe(503);
  });

  it("GET redirects (303) to the confirmation page with the same query and never calls the API", async () => {
    const mockFetch = vi.fn();
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const res = GET(new NextRequest(`http://localhost:3000/api/email/unsubscribe?${QUERY}`));
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(`http://localhost:3000/email/unsubscribe?${QUERY}`);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
