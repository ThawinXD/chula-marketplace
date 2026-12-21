import { randomBytes } from "node:crypto";
import { generateCodeVerifier, generateState, Google } from "arctic";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, fetchMe, isApiError } from "@/lib/api-client";
import {
  clearSessionCookies,
  encryptOAuthCookie,
  OAUTH_COOKIE_MAX_AGE,
  SESSION_COOKIE_NAME,
  setOAuthCookie,
} from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { sanitizeReturnTo } from "@/lib/format";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const env = getServerEnv();
  const isReauth = request.nextUrl.searchParams.get("reauth") === "1";
  const nextRaw = request.nextUrl.searchParams.get("next");
  const returnTo = isReauth
    ? "/me/privacy?delete=1"
    : sanitizeReturnTo(nextRaw, "/");

  function redirectToLogin(errorCode: string, clearCookies = false): NextResponse {
    const res = NextResponse.redirect(
      new URL(
        `/login?error=${encodeURIComponent(errorCode)}&next=${encodeURIComponent(returnTo)}`,
        env.NEXT_PUBLIC_WEB_BASE_URL,
      ),
    );
    res.headers.set("Cache-Control", "no-store");
    if (clearCookies) {
      clearSessionCookies(res.cookies);
    }
    return res;
  }

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.OAUTH_COOKIE_SECRET) {
    return redirectToLogin("OFFLINE");
  }

  let loginHint: string | null = null;
  if (isReauth) {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (!token) {
      return redirectToLogin("UNAUTHENTICATED", true);
    }
    const client = extractClientContext(request.headers);
    try {
      const me = await fetchMe(token, client);
      loginHint = me.email?.trim() || null;
    } catch (error) {
      if (isApiError(error) && error.status === 401) {
        return redirectToLogin("UNAUTHENTICATED", true);
      }
      // API unreachable/transient error: proceed without login_hint rather than blocking re-auth.
    }
  }

  const redirectUri = `${env.NEXT_PUBLIC_WEB_BASE_URL}/api/auth/google/callback`;
  const google = new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, redirectUri);

  const state = generateState();
  const codeVerifier = generateCodeVerifier();
  const nonce = randomBytes(24).toString("base64url");

  const authUrl = google.createAuthorizationURL(state, codeVerifier, [
    "openid",
    "email",
    "profile",
  ]);
  authUrl.searchParams.set("prompt", "select_account");
  authUrl.searchParams.set("nonce", nonce);

  if (env.AUTH_REQUIRE_CHULA && env.CHULA_HD) {
    authUrl.searchParams.set("hd", env.CHULA_HD);
  }

  if (isReauth && loginHint) {
    authUrl.searchParams.set("login_hint", loginHint);
  }

  const sealed = encryptOAuthCookie(
    {
      state,
      codeVerifier,
      nonce,
      returnTo,
      reauth: isReauth,
      exp: Date.now() + OAUTH_COOKIE_MAX_AGE * 1000,
    },
    env.OAUTH_COOKIE_SECRET,
  );

  const response = NextResponse.redirect(authUrl);
  response.headers.set("Cache-Control", "no-store");
  setOAuthCookie(response, sealed);
  return response;
}
