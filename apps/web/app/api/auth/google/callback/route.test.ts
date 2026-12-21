import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  encryptOAuthCookie,
  OAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  SIGNED_IN_HINT_COOKIE_NAME,
} from "@/lib/cookies";
import { resetServerEnvCache } from "@/lib/env";

const TEST_OAUTH_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

const cookieMap = new Map<string, string>();
const validateAuthorizationCodeMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get(name: string) {
      const value = cookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
  }),
}));

vi.mock("arctic", async () => {
  const actual = await vi.importActual<typeof import("arctic")>("arctic");
  class MockGoogle {
    validateAuthorizationCode = validateAuthorizationCodeMock;
  }
  return {
    ...actual,
    Google: MockGoogle,
  };
});

import { GET } from "./route";

describe("GET /api/auth/google/callback", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    cookieMap.clear();
    validateAuthorizationCodeMock.mockReset();
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    process.env.OAUTH_COOKIE_SECRET = TEST_OAUTH_SECRET;
    process.env.NEXT_PUBLIC_WEB_BASE_URL = "http://localhost:3000";
    resetServerEnvCache();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  function seedOAuthCookie(overrides?: { state?: string; reauth?: boolean; returnTo?: string }) {
    const sealed = encryptOAuthCookie(
      {
        state: overrides?.state ?? "expected-state",
        codeVerifier: "verifier-123",
        nonce: "nonce-456",
        returnTo: overrides?.returnTo ?? "/sell",
        reauth: overrides?.reauth ?? false,
        exp: Date.now() + 60_000,
      },
      TEST_OAUTH_SECRET,
    );
    cookieMap.set(OAUTH_COOKIE_NAME, sealed);
  }

  it("redirects with UNAUTHENTICATED when __Host-oauth cookie is missing", async () => {
    const req = new NextRequest(
      "http://localhost:3000/api/auth/google/callback?code=auth-code&state=expected-state",
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/login?error=UNAUTHENTICATED&next=%2F",
    );
  });

  it("sets both session cookies and redirects to /welcome when needsPolicyAck is true", async () => {
    seedOAuthCookie();
    validateAuthorizationCodeMock.mockResolvedValue({
      idToken: () => "google.id.token",
    });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          sessionToken: "sess-token-xyz",
          user: {
            id: "user-1",
            role: "USER",
            isChulaVerified: false,
            createdAt: "2026-12-14T00:00:00.000Z",
          },
          needsPolicyAck: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const req = new NextRequest(
      "http://localhost:3000/api/auth/google/callback?code=auth-code&state=expected-state",
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/welcome?next=%2Fsell");
    expect(res.cookies.get(SESSION_COOKIE_NAME)?.value).toBe("sess-token-xyz");
    expect(res.cookies.get(SIGNED_IN_HINT_COOKIE_NAME)?.value).toBe("1");
    expect(res.cookies.get(OAUTH_COOKIE_NAME)?.value).toBe("");
  });

  it("preserves existing session cookie on REAUTH_ACCOUNT_MISMATCH", async () => {
    seedOAuthCookie({ reauth: true, returnTo: "/me/privacy?delete=1" });
    cookieMap.set(SESSION_COOKIE_NAME, "existing-session-token");
    validateAuthorizationCodeMock.mockResolvedValue({
      idToken: () => "google.id.token",
    });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({ error: { code: "REAUTH_ACCOUNT_MISMATCH", message: "Wrong Google user" } }),
        { status: 403, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const req = new NextRequest(
      "http://localhost:3000/api/auth/google/callback?code=auth-code&state=expected-state",
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe(
      "http://localhost:3000/me/privacy?delete=1&reauth=mismatch",
    );
    expect(res.cookies.get(SESSION_COOKIE_NAME)).toBeUndefined();
  });

  it("skips /welcome redirect on reauth even when backend reports needsPolicyAck=true", async () => {
    seedOAuthCookie({ reauth: true, returnTo: "/me/privacy?delete=1" });
    cookieMap.set(SESSION_COOKIE_NAME, "existing-session-token");
    validateAuthorizationCodeMock.mockResolvedValue({
      idToken: () => "google.id.token",
    });
    globalThis.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          sessionToken: "sess-reauth-xyz",
          user: {
            id: "user-1",
            role: "USER",
            isChulaVerified: true,
            createdAt: "2026-12-14T00:00:00.000Z",
          },
          needsPolicyAck: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    ) as unknown as typeof fetch;

    const req = new NextRequest(
      "http://localhost:3000/api/auth/google/callback?code=auth-code&state=expected-state",
    );
    const res = await GET(req);
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("http://localhost:3000/me/privacy?delete=1");
  });
});
