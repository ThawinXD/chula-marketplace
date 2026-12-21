"use server";

import {
  EndItemRequestSchema,
  UuidSchema,
  type EndOutcome,
  type ErrorCode,
  type Quota,
} from "@chula-marketplace/shared";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { deleteMySale, isApiError, postEndItem, postRenewItem } from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type RenewActionResult =
  | { ok: true; expiresAt: string }
  | {
      ok: false;
      code: ErrorCode | "OFFLINE" | "UNKNOWN";
      quota?: Quota;
      retryAfterSec?: number;
    };

export async function renewListingAction(itemId: string): Promise<RenewActionResult> {
  if (!UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const res = await postRenewItem(token, itemId, client);
    updateTag(`item:${itemId}`);
    updateTag("browse");
    updateTag("meta");
    updateTag("search-suggestions");
    return { ok: true, expiresAt: res.expiresAt };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        const store = await cookies();
        clearSessionCookies(store);
      }
      const details = error.details ?? {};
      const quota =
        typeof details.live === "number" && typeof details.max === "number"
          ? { live: details.live, max: details.max }
          : undefined;
      return {
        ok: false,
        code: error.isOffline ? "OFFLINE" : error.code,
        quota,
        retryAfterSec: error.retryAfterSec,
      };
    }
    return { ok: false, code: "OFFLINE" };
  }
}

export type EndActionResult =
  | { ok: true }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN" };

export async function endListingAction(
  itemId: string,
  outcome: EndOutcome,
): Promise<EndActionResult> {
  if (!UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = EndItemRequestSchema.safeParse({ outcome });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    await postEndItem(token, itemId, parsed.data, client);
    updateTag(`item:${itemId}`);
    updateTag("browse");
    updateTag("meta");
    updateTag("search-suggestions");
    return { ok: true };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        const store = await cookies();
        clearSessionCookies(store);
      }
      return { ok: false, code: error.isOffline ? "OFFLINE" : error.code };
    }
    return { ok: false, code: "OFFLINE" };
  }
}

export type DeleteSaleActionResult =
  | { ok: true }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN" };

/**
 * Deletes one entry of the seller's sales history. An entry that is already gone counts as done,
 * so a second click or another tab never shows an error. The page is private and dynamic, so there
 * is no cache to expire; the client refreshes it.
 */
export async function deleteSaleAction(saleId: string): Promise<DeleteSaleActionResult> {
  if (!UuidSchema.safeParse(saleId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    await deleteMySale(token, saleId, client);
    return { ok: true };
  } catch (error) {
    if (isApiError(error)) {
      if (error.code === "NOT_FOUND") {
        return { ok: true };
      }
      if (error.status === 401) {
        const store = await cookies();
        clearSessionCookies(store);
      }
      return { ok: false, code: error.isOffline ? "OFFLINE" : error.code };
    }
    return { ok: false, code: "OFFLINE" };
  }
}
