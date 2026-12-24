"use server";

import {
  EmailPreferencesPatchSchema,
  type EmailPreferences,
  type EmailPreferencesPatch,
  type ErrorCode,
} from "@chula-marketplace/shared";
import { cookies } from "next/headers";
import { isApiError, patchEmailPreferences } from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type EmailPreferencesResult =
  | { ok: true; emailPreferences: EmailPreferences }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN" };

export async function updateEmailPreferencesAction(
  patch: EmailPreferencesPatch,
): Promise<EmailPreferencesResult> {
  const parsed = EmailPreferencesPatchSchema.safeParse(patch);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const res = await patchEmailPreferences(token, parsed.data, client);
    return { ok: true, emailPreferences: res.emailPreferences };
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
