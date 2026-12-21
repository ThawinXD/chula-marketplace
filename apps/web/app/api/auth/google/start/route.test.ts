import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OAUTH_COOKIE_NAME, SESSION_COOKIE_NAME, SIGNED_IN_HINT_COOKIE_NAME } from "@/lib/cookies";
import { resetServerEnvCache } from "@/lib/env";

const TEST_OAUTH_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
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

describe("GET /api/auth/google/start", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    cookieMap.clear();
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    process.env.OAUTH_COOKIE_SECRET = TEST_OAUTH_SECRET;
    process.env.NEXT_PUBLIC_WEB_BASE_URL = "http://localhost:3000";
    process.env.AUTH_REQUIRE_CHULA = "true";
    process.env.CHULA_HD = "student.chula.ac.th";
    resetServerEnvCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("uses server-verified me.email as login_hint on reauth=1 and ignores attacker query param", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-valid");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ id: "u1", email: "verified@student.chula.ac.th", role: "USER" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const res = await GET(
      new NextRequest(
        "http://localhost:3000/api/auth/google/start?reauth=1&login_hint=attacker@example.com&next=%2Fevil",
      ),
    );
    expect(res.status).toBe(307);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const location = new URL(res.headers.get("location")!);
    expect(location.searchParams.get("login_hint")).toBe("verified@student.chula.ac.th");
    expect(location.searchParams.get("hd")).toBe("student.chula.ac.th");
    expect(res.cookies.get(OAUTH_COOKIE_NAME)?.value).toBeTruthy();
  });

  it("redirects unauthenticated reauth=1 requests to /login and clears stale cookies", async () => {
    const missingCookieRes = await GET(
      new NextRequest("http://localhost:3000/api/auth/google/start?reauth=1"),
    );
    expect(missingCookieRes.status).toBe(307);
    expect(missingCookieRes.headers.get("location")).toBe(
      "http://localhost:3000/login?error=UNAUTHENTICATED&next=%2Fme%2Fprivacy%3Fdelete%3D1",
    );
    expect(missingCookieRes.headers.get("cache-control")).toBe("no-store");
    const missingCookies = missingCookieRes.headers.getSetCookie().join(";");
    expect(missingCookies).toContain(`${SESSION_COOKIE_NAME}=;`);
    expect(missingCookies).toContain(`${SIGNED_IN_HINT_COOKIE_NAME}=;`);

    cookieMap.set(SESSION_COOKIE_NAME, "sess-revoked");
    globalThis.fetch = vi.fn(async () =>
      new Response(JSON.stringify({ error: { code: "UNAUTHENTICATED", message: "Expired" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    ) as unknown as typeof fetch;

    const revokedRes = await GET(
      new NextRequest("http://localhost:3000/api/auth/google/start?reauth=1"),
    );
    expect(revokedRes.status).toBe(307);
    expect(revokedRes.headers.get("location")).toBe(
      "http://localhost:3000/login?error=UNAUTHENTICATED&next=%2Fme%2Fprivacy%3Fdelete%3D1",
    );
  });
});
