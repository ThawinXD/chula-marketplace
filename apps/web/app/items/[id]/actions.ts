"use server";

import {
  CreateReportRequestSchema,
  UuidSchema,
  type ErrorCode,
  type ReportReason,
} from "@chula-marketplace/shared";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { isApiError, postItemReport } from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type SubmitReportResult =
  | { ok: true }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN"; retryAfterSec?: number };

export async function submitReportAction(
  itemId: string,
  input: { reason: ReportReason; details?: string },
): Promise<SubmitReportResult> {
  if (!UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = CreateReportRequestSchema.safeParse({
    reason: input.reason,
    details: input.details?.trim() ? input.details : undefined,
  });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    await postItemReport(token, itemId, parsed.data, client);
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
      return {
        ok: false,
        code: error.isOffline ? "OFFLINE" : error.code,
        retryAfterSec: error.retryAfterSec,
      };
    }
    return { ok: false, code: "OFFLINE" };
  }
}
