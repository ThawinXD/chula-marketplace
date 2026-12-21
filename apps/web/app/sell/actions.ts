"use server";

import {
  PublishRequestSchema,
  UploadSlotsRequestSchema,
  UuidSchema,
  type ErrorCode,
  type PublishRequest,
  type Quota,
  type SellerItem,
  type UploadSlot,
  type UploadSlotsRequest,
} from "@chula-marketplace/shared";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import {
  deleteUpload,
  isApiError,
  postPublishItem,
  postUploadSlots,
} from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type UploadSlotsActionResult =
  | { ok: true; slots: UploadSlot[] }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN"; retryAfterSec?: number };

export async function requestUploadSlotsAction(
  input: UploadSlotsRequest,
): Promise<UploadSlotsActionResult> {
  const parsed = UploadSlotsRequestSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const res = await postUploadSlots(token, parsed.data, client);
    return { ok: true, slots: res.slots };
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

export async function discardUploadAction(uploadId: string): Promise<void> {
  if (!UuidSchema.safeParse(uploadId).success) return;
  const token = await getSessionToken();
  if (!token) return;
  const client = await getRequestClientContext();
  try {
    await deleteUpload(token, uploadId, client);
  } catch {
    // Best-effort cleanup; orphaned uploads expire within 24 hours
  }
}

export type PublishActionResult =
  | { ok: true; item: SellerItem }
  | {
      ok: false;
      code: ErrorCode | "OFFLINE" | "UNKNOWN";
      fields?: Record<string, string>;
      uploadId?: string;
      quota?: Quota;
      retryAfterSec?: number;
    };

export async function publishListingAction(
  input: PublishRequest,
): Promise<PublishActionResult> {
  const parsed = PublishRequestSchema.safeParse(input);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const path = issue.path.join(".") || "_root";
      if (!fields[path]) fields[path] = issue.message;
    }
    return { ok: false, code: "VALIDATION_FAILED", fields };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const item = await postPublishItem(token, parsed.data, client);
    updateTag(`item:${item.id}`);
    updateTag("browse");
    updateTag("meta");
    updateTag("search-suggestions");
    return { ok: true, item };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        const store = await cookies();
        clearSessionCookies(store);
      }
      const details = error.details ?? {};
      const fields =
        typeof details.fields === "object" && details.fields !== null
          ? (details.fields as Record<string, string>)
          : undefined;
      const uploadId =
        typeof details.uploadId === "string" ? details.uploadId : undefined;
      const quota =
        typeof details.live === "number" && typeof details.max === "number"
          ? { live: details.live, max: details.max }
          : undefined;

      return {
        ok: false,
        code: error.isOffline ? "OFFLINE" : error.code,
        fields,
        uploadId,
        quota,
        retryAfterSec: error.retryAfterSec,
      };
    }
    return { ok: false, code: "OFFLINE" };
  }
}
