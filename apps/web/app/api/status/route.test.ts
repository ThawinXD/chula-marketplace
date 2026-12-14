import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import { GET } from "./route";

describe("GET /api/status", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-token";
    resetServerEnvCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("returns down and null announcement when the API is unreachable", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new Error("ECONNREFUSED")) as unknown as typeof fetch;

    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toContain("s-maxage=30");
    expect(await res.json()).toEqual({ status: "down", announcement: null });
  });

  it("returns ok and current announcement when healthy", async () => {
    const announcement = {
      id: "ann-1",
      message: "แจ้งข่าวทดสอบ",
      linkUrl: "/legal/terms",
      tone: "INFO",
      dismissible: true,
      endsAt: "2026-12-31T00:00:00Z",
    };

    globalThis.fetch = vi.fn().mockImplementation((url: URL | string) => {
      const href = String(url);
      if (href.endsWith("/health")) {
        return Promise.resolve(
          new Response(
            JSON.stringify({ status: "ok", db: "ok", storage: "ok", search: "ok" }),
            { status: 200 },
          ),
        );
      }
      return Promise.resolve(new Response(JSON.stringify(announcement), { status: 200 }));
    }) as unknown as typeof fetch;

    const res = await GET();
    expect(await res.json()).toEqual({ status: "ok", announcement });
  });
});
