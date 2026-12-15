import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import type { MeResponse } from "@chula-marketplace/shared";
import {
  extractClientContext,
  fetchMe,
  isApiError,
  type ClientContext,
} from "./api-client";
import { SESSION_COOKIE_NAME } from "./cookies";
import { sanitizeReturnTo } from "./format";

export async function getSessionToken(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function getRequestClientContext(): Promise<ClientContext> {
  const hdrs = await headers();
  return extractClientContext(hdrs);
}

export interface AuthSessionResult {
  token: string;
  me: MeResponse;
  client: ClientContext;
}

/**
 * Loads the current authenticated user if a valid session cookie is present.
 * Returns null for guests or expired/revoked sessions.
 */
export async function getOptionalAuth(): Promise<AuthSessionResult | null> {
  const token = await getSessionToken();
  if (!token) return null;
  const client = await getRequestClientContext();
  try {
    const me = await fetchMe(token, client);
    return { token, me, client };
  } catch (error) {
    unstable_rethrow(error);
    if (isApiError(error) && error.status === 401) {
      return null;
    }
    throw error;
  }
}

/**
 * Enforces an authenticated session (and policy acknowledgement unless opted out)
 * for dynamic Server Components. Redirects unauthenticated visitors to `/login`.
 */
export async function requireAuth(options?: {
  allowPolicyUnacked?: boolean;
  nextPath?: string;
}): Promise<AuthSessionResult> {
  const next = sanitizeReturnTo(options?.nextPath, "/");
  const token = await getSessionToken();
  if (!token) {
    redirect(`/login?next=${encodeURIComponent(next)}`);
  }

  const client = await getRequestClientContext();
  let me: MeResponse;
  try {
    me = await fetchMe(token, client);
  } catch (error) {
    unstable_rethrow(error);
    if (isApiError(error) && error.status === 401) {
      redirect(`/api/auth/clear?next=${encodeURIComponent(next)}`);
    }
    throw error;
  }

  if (me.needsPolicyAck && !options?.allowPolicyUnacked) {
    redirect(`/welcome?next=${encodeURIComponent(next)}`);
  }

  return { token, me, client };
}

/**
 * Guards the `/admin/*` console: guests, expired sessions, and non-admin users receive a
 * standard HTTP 404 (`notFound()`) so admin routes are never advertised.
 */
export async function requireAdmin(nextPath = "/admin"): Promise<AuthSessionResult> {
  const token = await getSessionToken();
  if (!token) {
    notFound();
  }

  const client = await getRequestClientContext();
  let me: MeResponse;
  try {
    me = await fetchMe(token, client);
  } catch (error) {
    unstable_rethrow(error);
    if (isApiError(error) && (error.status === 401 || error.status === 403)) {
      notFound();
    }
    throw error;
  }

  if (me.role !== "ADMIN") {
    notFound();
  }

  if (me.needsPolicyAck) {
    redirect(`/welcome?next=${encodeURIComponent(sanitizeReturnTo(nextPath, "/admin"))}`);
  }

  return { token, me, client };
}
