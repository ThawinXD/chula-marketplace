import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import { POST } from "./route";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

function makeContext(id: string) {
  return { params: Promise.resolve({ id }) };
}

describe("POST /api/items/[id]/views", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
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

  it("returns 403 for cross-site or originless view beacons", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_ID}/views`, {
        method: "POST",
        headers: { origin: "https://evil.example" },
      }),
      makeContext(ITEM_ID),
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 400 for non-UUID item IDs without calling API", async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      new NextRequest("http://localhost:3000/api/items/bad-id/views", {
        method: "POST",
        headers: { "sec-fetch-site": "same-origin" },
      }),
      makeContext("bad-id"),
    );
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("returns 204 and forwards valid same-origin view ping even when upstream throws", async () => {
    const fetchMock = vi.fn(async () => {
      throw new TypeError("network down");
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const res = await POST(
      new NextRequest(`http://localhost:3000/api/items/${ITEM_ID}/views`, {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
      }),
      makeContext(ITEM_ID),
    );
    expect(res.status).toBe(204);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
