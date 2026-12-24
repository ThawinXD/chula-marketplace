"use server";

import { DeleteAccountRequestSchema, type ErrorCode } from "@chula-marketplace/shared";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { deleteMyAccount, isApiError } from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type DeleteAccountResult =
  | { ok: true }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN"; retryAfterSec?: number };

export async function deleteAccountAction(confirmInput: string): Promise<DeleteAccountResult> {
  const parsed = DeleteAccountRequestSchema.safeParse({ confirm: confirmInput.trim() });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const res = await deleteMyAccount(token, parsed.data, client);
    for (const itemId of res.removedItemIds) {
      updateTag(`item:${itemId}`);
    }
    updateTag("browse");
    updateTag("meta");
    updateTag("search-suggestions");
    clearSessionCookies(await cookies());
    return { ok: true };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        clearSessionCookies(await cookies());
      }
      return {
        ok: false,
        code: error.isOffline ? "OFFLINE" : error.code,
        retryAfterSec: error.retryAfterSec,
      };
    }
    return { ok: false, code: "OFFLINE" };
  }
}
