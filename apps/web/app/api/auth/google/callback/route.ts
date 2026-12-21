import { timingSafeEqual } from "node:crypto";
import { ArcticFetchError, Google, OAuth2RequestError } from "arctic";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, isApiError, postGoogleAuth } from "@/lib/api-client";
import {
  clearOAuthCookie,
  clearSessionCookies,
  decryptOAuthCookie,
  OAUTH_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  setSessionCookies,
} from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { sanitizeReturnTo } from "@/lib/format";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function GET(request: NextRequest): Promise<NextResponse> {
  const env = getServerEnv();
  const baseUrl = env.NEXT_PUBLIC_WEB_BASE_URL;
  const cookieStore = await cookies();

  const rawOAuth = cookieStore.get(OAUTH_COOKIE_NAME)?.value;
  const oauthError = request.nextUrl.searchParams.get("error");
  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");

  const payload =
    rawOAuth && env.OAUTH_COOKIE_SECRET
      ? decryptOAuthCookie(rawOAuth, env.OAUTH_COOKIE_SECRET)
      : null;

  const returnTo = sanitizeReturnTo(payload?.returnTo, "/");

  function redirectWithError(errorCode: string, clearSession = false): NextResponse {
    const target = new URL(
      `/login?error=${encodeURIComponent(errorCode)}&next=${encodeURIComponent(returnTo)}`,
      baseUrl,
    );
    const res = NextResponse.redirect(target);
    res.headers.set("Cache-Control", "no-store");
    clearOAuthCookie(res);
    if (clearSession) clearSessionCookies(res.cookies);
    return res;
  }

  if (oauthError || !code || !state || !payload || !safeEqual(state, payload.state)) {
    console.warn("[auth/google/callback] invalid callback request or missing oauth cookie", {
      oauthError: oauthError ?? null,
      hasCode: Boolean(code),
      hasState: Boolean(state),
      hasOAuthCookie: Boolean(rawOAuth),
      cookieValid: Boolean(payload),
      stateMatch: Boolean(state && payload && safeEqual(state, payload.state)),
    });
    return redirectWithError("UNAUTHENTICATED");
  }

  const redirectUri = `${baseUrl}/api/auth/google/callback`;
  const google = new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, redirectUri);

  let idToken: string;
  try {
    const tokens = await google.validateAuthorizationCode(code, payload.codeVerifier);
    idToken = tokens.idToken();
  } catch (error) {
    if (error instanceof OAuth2RequestError) {
      console.warn("[auth/google/callback] Google token exchange rejected", {
        code: error.code,
        description: error.description,
      });
    } else if (error instanceof ArcticFetchError) {
      console.warn("[auth/google/callback] Failed to reach Google token endpoint");
    } else {
      console.warn("[auth/google/callback] Token exchange error", {
        name: error instanceof Error ? error.name : "unknown",
      });
    }
    return redirectWithError("UNAUTHENTICATED");
  }

  const client = extractClientContext(request.headers);
  const existingSession = payload.reauth
    ? cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null
    : null;

  try {
    const result = await postGoogleAuth(
      {
        idToken,
        nonce: payload.nonce,
        reauth: payload.reauth || undefined,
      },
      client,
      existingSession,
    );

    const destPath =
      result.needsPolicyAck && !payload.reauth
        ? `/welcome?next=${encodeURIComponent(returnTo)}`
        : returnTo;

    const response = NextResponse.redirect(new URL(destPath, baseUrl));
    response.headers.set("Cache-Control", "no-store");
    clearOAuthCookie(response);
    setSessionCookies(response.cookies, result.sessionToken);
    return response;
  } catch (error) {
    if (isApiError(error)) {
      console.warn("[auth/google/callback] API /auth/google failed", {
        status: error.status,
        code: error.code,
        isOffline: error.isOffline,
      });
      if (error.code === "REAUTH_ACCOUNT_MISMATCH") {
        // Keep the existing session cookie intact and bounce back to the delete dialog
        const res = NextResponse.redirect(
          new URL("/me/privacy?delete=1&reauth=mismatch", baseUrl),
        );
        res.headers.set("Cache-Control", "no-store");
        clearOAuthCookie(res);
        return res;
      }
      if (error.isOffline) {
        return redirectWithError("OFFLINE");
      }
      if (
        error.code === "CHULA_ACCOUNT_REQUIRED" ||
        error.code === "ACCOUNT_BANNED" ||
        error.code === "RATE_LIMITED" ||
        error.code === "UNAUTHENTICATED"
      ) {
        return redirectWithError(error.code, error.status === 401);
      }
    }
    return redirectWithError("UNAUTHENTICATED");
  }
}
