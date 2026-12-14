import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "__Host-session";
export const SIGNED_IN_HINT_COOKIE_NAME = "__Host-signed-in";
export const OAUTH_COOKIE_NAME = "__Host-oauth";

export const SESSION_COOKIE_MAX_AGE = 30 * 24 * 60 * 60; // 30 days
export const OAUTH_COOKIE_MAX_AGE = 10 * 60; // 10 minutes

export interface OAuthCookiePayload {
  state: string;
  codeVerifier: string;
  nonce: string;
  returnTo: string;
  reauth: boolean;
  exp: number; // unix ms
}

function deriveAesKey(secret: string): Buffer {
  if (!secret || secret.length < 16) {
    throw new Error("OAUTH_COOKIE_SECRET must be configured with at least 16 characters");
  }
  return createHash("sha256").update(secret, "utf8").digest();
}

export function encryptOAuthCookie(payload: OAuthCookiePayload, secret: string): string {
  const key = deriveAesKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const plaintext = Buffer.from(JSON.stringify(payload), "utf8");
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]).toString("base64url");
}

export function decryptOAuthCookie(
  raw: string,
  secret: string,
  nowMs: number = Date.now(),
): OAuthCookiePayload | null {
  try {
    const key = deriveAesKey(secret);
    const buf = Buffer.from(raw, "base64url");
    if (buf.length < 12 + 16 + 2) return null;
    const iv = buf.subarray(0, 12);
    const tag = buf.subarray(12, 28);
    const ciphertext = buf.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString(
      "utf8",
    );
    const parsed = JSON.parse(decrypted) as Partial<OAuthCookiePayload>;
    if (
      typeof parsed.state !== "string" ||
      typeof parsed.codeVerifier !== "string" ||
      typeof parsed.nonce !== "string" ||
      typeof parsed.returnTo !== "string" ||
      typeof parsed.reauth !== "boolean" ||
      typeof parsed.exp !== "number"
    ) {
      return null;
    }
    if (parsed.exp <= nowMs) return null;
    return parsed as OAuthCookiePayload;
  } catch {
    return null;
  }
}

interface CookieSetter {
  set(
    name: string,
    value: string,
    options?: {
      path?: string;
      secure?: boolean;
      httpOnly?: boolean;
      sameSite?: "lax" | "strict" | "none";
      maxAge?: number;
    },
  ): unknown;
}

export function setSessionCookies(cookiesStore: CookieSetter, rawSessionToken: string): void {
  cookiesStore.set(SESSION_COOKIE_NAME, rawSessionToken, {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
  // Non-HttpOnly hint with no identifier so cached pages can pick guest vs signed-in UI
  cookiesStore.set(SIGNED_IN_HINT_COOKIE_NAME, "1", {
    path: "/",
    secure: true,
    httpOnly: false,
    sameSite: "lax",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
}

export function clearSessionCookies(cookiesStore: CookieSetter): void {
  cookiesStore.set(SESSION_COOKIE_NAME, "", {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    maxAge: 0,
  });
  cookiesStore.set(SIGNED_IN_HINT_COOKIE_NAME, "", {
    path: "/",
    secure: true,
    httpOnly: false,
    sameSite: "lax",
    maxAge: 0,
  });
}

export function setOAuthCookie(response: NextResponse, sealedValue: string): void {
  response.cookies.set(OAUTH_COOKIE_NAME, sealedValue, {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    maxAge: OAUTH_COOKIE_MAX_AGE,
  });
}

export function clearOAuthCookie(response: NextResponse): void {
  response.cookies.set(OAUTH_COOKIE_NAME, "", {
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    maxAge: 0,
  });
}
