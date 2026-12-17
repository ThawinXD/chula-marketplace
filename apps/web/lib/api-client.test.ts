import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, patchEmailPreferences, postEmailUnsubscribe } from "./api-client";
import { resetServerEnvCache } from "./env";

describe("apiRequest", () => {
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

  it("attaches internal auth headers and omits X-Client-IP on server renders", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const data = await apiRequest<{ ok: boolean }>("/meta");
    expect(data).toEqual({ ok: true });

    const [, init] = mockFetch.mock.calls[0] as [URL, RequestInit];
    const headers = init.headers as Headers;
    expect(headers.get("X-Internal-Token")).toBe("test-internal-token");
    expect(headers.get("X-Request-Id")).toMatch(/^[0-9a-f-]{36}$/i);
    expect(headers.get("X-Client-IP")).toBeNull();
  });

  it("retries GET once on 5xx but never retries POST", async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("err", { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ok: true }), { status: 200 }));
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    const result = await apiRequest<{ ok: boolean }>("/meta");
    expect(result.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(2);

    const postFetch = vi.fn().mockResolvedValue(new Response("err", { status: 502 }));
    globalThis.fetch = postFetch as unknown as typeof fetch;

    await expect(apiRequest("/items", { method: "POST", body: {} })).rejects.toBeInstanceOf(
      ApiError,
    );
    expect(postFetch).toHaveBeenCalledTimes(1);
  });

  it("parses typed error bodies and Retry-After on 429", async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "RATE_LIMITED", message: "Too many requests" },
        }),
        {
          status: 429,
          headers: { "Content-Type": "application/json", "Retry-After": "7200" },
        },
      ),
    );
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    try {
      await apiRequest("/items/abc/contact", { retries: 0 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(429);
      expect(apiErr.code).toBe("RATE_LIMITED");
      expect(apiErr.retryAfterSec).toBe(7200);
    }
  });

  it("rethrows Next.js prerender abort errors instead of wrapping them as OFFLINE", async () => {
    const prerenderAbort = Object.assign(new Error("prerender aborted"), {
      digest: "HANGING_PROMISE_REJECTION",
    });
    const mockFetch = vi.fn().mockRejectedValue(prerenderAbort);
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    await expect(apiRequest("/meta")).rejects.toBe(prerenderAbort);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe("email preference endpoints", () => {
  const originalFetch = globalThis.fetch;
  const client = { ip: "203.0.113.7", ua: "Vitest", country: "TH" };

  beforeEach(() => {
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    resetServerEnvCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("patchEmailPreferences sends the patch with the session and returns the saved preferences", async () => {
    const saved = { emailPreferences: { expiryReminders: false, moderationNotices: true } };
    const mockFetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(saved), { status: 200 }));
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    await expect(patchEmailPreferences("sess-1", { expiryReminders: false }, client)).resolves.toEqual(saved);

    const [url, init] = mockFetch.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe("http://127.0.0.1:8080/v1/me/email-preferences");
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(init.body as string)).toEqual({ expiryReminders: false });
    const headers = init.headers as Headers;
    expect(headers.get("Authorization")).toBe("Session sess-1");
    expect(headers.get("X-Client-IP")).toBe("203.0.113.7");
  });

  it("postEmailUnsubscribe posts without a session and resolves on 204", async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    globalThis.fetch = mockFetch as unknown as typeof fetch;
    const body = {
      userId: "11111111-1111-4111-8111-111111111111",
      category: "expiry" as const,
      token: "abcdefghijklmnopqrstuvwxyz",
    };

    await expect(postEmailUnsubscribe(body, client)).resolves.toBeUndefined();

    const [url, init] = mockFetch.mock.calls[0] as [URL, RequestInit];
    expect(url.toString()).toBe("http://127.0.0.1:8080/v1/email/unsubscribe");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body as string)).toEqual(body);
    expect((init.headers as Headers).get("Authorization")).toBeNull();
  });

  it("postEmailUnsubscribe maps a 403 to a FORBIDDEN ApiError", async () => {
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "FORBIDDEN", message: "Bad token" } }), {
        status: 403,
      }),
    ) as unknown as typeof fetch;

    const err = await postEmailUnsubscribe(
      { userId: "11111111-1111-4111-8111-111111111111", category: "moderation", token: "x".repeat(32) },
      client,
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(403);
    expect((err as ApiError).code).toBe("FORBIDDEN");
  });
});
