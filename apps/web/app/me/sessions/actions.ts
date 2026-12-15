"use server";

import { UuidSchema, type ErrorCode } from "@chula-marketplace/shared";
import { cookies } from "next/headers";
import { deleteMySession, deleteOtherSessions, isApiError } from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type SessionActionResult =
  | { ok: true }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN" };

export async function revokeSessionAction(sessionId: string): Promise<SessionActionResult> {
  const parsed = UuidSchema.safeParse(sessionId);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    await deleteMySession(token, parsed.data, client);
    return { ok: true };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        clearSessionCookies(await cookies());
      }
      return { ok: false, code: error.isOffline ? "OFFLINE" : error.code };
    }
    return { ok: false, code: "OFFLINE" };
  }
}

export async function revokeOtherSessionsAction(): Promise<SessionActionResult> {
  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    await deleteOtherSessions(token, client);
    return { ok: true };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        clearSessionCookies(await cookies());
      }
      return { ok: false, code: error.isOffline ? "OFFLINE" : error.code };
    }
    return { ok: false, code: "OFFLINE" };
  }
}
