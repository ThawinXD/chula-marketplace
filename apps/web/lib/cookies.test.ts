import { describe, expect, it } from "vitest";
import {
  clearSessionCookies,
  decryptOAuthCookie,
  encryptOAuthCookie,
  SESSION_COOKIE_NAME,
  setSessionCookies,
  SIGNED_IN_HINT_COOKIE_NAME,
} from "./cookies";

const TEST_SECRET = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

describe("OAuth & session cookie helpers", () => {
  it("encrypts and decrypts OAuth payload with AES-256-GCM", () => {
    const now = 1_700_000_000_000;
    const payload = {
      state: "state-123",
      codeVerifier: "verifier-456",
      nonce: "nonce-789",
      returnTo: "/sell",
      reauth: false,
      exp: now + 600_000,
    };

    const sealed = encryptOAuthCookie(payload, TEST_SECRET);
    expect(decryptOAuthCookie(sealed, TEST_SECRET, now + 1000)).toEqual(payload);
    // Rejects expired payload
    expect(decryptOAuthCookie(sealed, TEST_SECRET, now + 600_001)).toBeNull();
    // Rejects tampered ciphertext
    const tampered = `${sealed.slice(0, -2)}AA`;
    expect(decryptOAuthCookie(tampered, TEST_SECRET, now + 1000)).toBeNull();
    // Rejects wrong secret
    expect(decryptOAuthCookie(sealed, "different-secret-0123456789abcdef", now + 1000)).toBeNull();
  });

  it("sets and clears both __Host-session and __Host-signed-in cookies together", () => {
    const calls: Array<{ name: string; value: string; options: Record<string, unknown> }> = [];
    const mockStore = {
      set(name: string, value: string, options?: Record<string, unknown>) {
        calls.push({ name, value, options: options ?? {} });
      },
    };

    setSessionCookies(mockStore, "raw-token-abc");
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({
      name: SESSION_COOKIE_NAME,
      value: "raw-token-abc",
      options: { path: "/", secure: true, httpOnly: true, sameSite: "lax" },
    });
    expect(calls[1]).toMatchObject({
      name: SIGNED_IN_HINT_COOKIE_NAME,
      value: "1",
      options: { path: "/", secure: true, httpOnly: false, sameSite: "lax" },
    });

    calls.length = 0;
    clearSessionCookies(mockStore);
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatchObject({ name: SESSION_COOKIE_NAME, options: { maxAge: 0 } });
    expect(calls[1]).toMatchObject({ name: SIGNED_IN_HINT_COOKIE_NAME, options: { maxAge: 0 } });
  });
});
