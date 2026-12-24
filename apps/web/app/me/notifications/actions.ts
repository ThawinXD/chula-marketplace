"use server";

import {
  EmailPreferencesPatchSchema,
  MarkNotificationsReadRequestSchema,
  NotificationEmailRequestSchema,
  NotificationEmailVerifySchema,
  type EmailPreferences,
  type EmailPreferencesPatch,
  type ErrorCode,
  type NotificationEmailState,
} from "@chula-marketplace/shared";
import { cookies } from "next/headers";
import {
  deleteNotificationEmail,
  isApiError,
  patchEmailPreferences,
  postMarkNotificationsRead,
  postNotificationEmail,
  postNotificationEmailVerify,
} from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type EmailPreferencesResult =
  | { ok: true; emailPreferences: EmailPreferences }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN" };

export type NotificationEmailResult =
  | { ok: true; state: NotificationEmailState }
  | {
      ok: false;
      code: ErrorCode | "OFFLINE" | "UNKNOWN";
      attemptsLeft?: number;
      retryAfterSec?: number;
    };

async function mapNotificationEmailError(error: unknown): Promise<NotificationEmailResult> {
  if (isApiError(error)) {
    if (error.status === 401) {
      clearSessionCookies(await cookies());
    }
    const attemptsLeft =
      typeof error.details?.attemptsLeft === "number" ? error.details.attemptsLeft : undefined;
    return {
      ok: false,
      code: error.isOffline ? "OFFLINE" : error.code,
      ...(attemptsLeft !== undefined ? { attemptsLeft } : {}),
      ...(error.retryAfterSec !== undefined ? { retryAfterSec: error.retryAfterSec } : {}),
    };
  }
  return { ok: false, code: "OFFLINE" };
}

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

export async function requestNotificationEmailAction(
  email: string,
): Promise<NotificationEmailResult> {
  const parsed = NotificationEmailRequestSchema.safeParse({ email });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const state = await postNotificationEmail(token, parsed.data, client);
    return { ok: true, state };
  } catch (error) {
    return mapNotificationEmailError(error);
  }
}

export async function verifyNotificationEmailAction(
  code: string,
): Promise<NotificationEmailResult> {
  const parsed = NotificationEmailVerifySchema.safeParse({ code });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const state = await postNotificationEmailVerify(token, parsed.data, client);
    return { ok: true, state };
  } catch (error) {
    return mapNotificationEmailError(error);
  }
}

export async function removeNotificationEmailAction(): Promise<NotificationEmailResult> {
  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const state = await deleteNotificationEmail(token, client);
    return { ok: true, state };
  } catch (error) {
    return mapNotificationEmailError(error);
  }
}

export async function markNotificationsReadAction(
  ids: string[],
): Promise<{ ok: true; unread: number } | { ok: false }> {
  const parsed = MarkNotificationsReadRequestSchema.safeParse({ ids });
  if (!parsed.success) {
    return { ok: false };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false };
  }
  const client = await getRequestClientContext();

  try {
    const res = await postMarkNotificationsRead(token, parsed.data, client);
    return { ok: true, unread: res.unread };
  } catch (error) {
    if (isApiError(error) && error.status === 401) {
      clearSessionCookies(await cookies());
    }
    return { ok: false };
  }
}
