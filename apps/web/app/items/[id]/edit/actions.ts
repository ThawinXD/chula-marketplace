"use server";

import {
  EditRequestSchema,
  UuidSchema,
  type EditRequest,
  type ErrorCode,
  type SellerItem,
} from "@chula-marketplace/shared";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { isApiError, patchEditItem } from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type EditActionResult =
  | { ok: true; item: SellerItem }
  | {
      ok: false;
      code: ErrorCode | "OFFLINE" | "UNKNOWN";
      fields?: Record<string, string>;
      uploadId?: string;
      retryAfterSec?: number;
    };

export async function editListingAction(
  itemId: string,
  input: EditRequest,
): Promise<EditActionResult> {
  if (!UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = EditRequestSchema.safeParse(input);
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
    const item = await patchEditItem(token, itemId, parsed.data, client);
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
      return {
        ok: false,
        code: error.isOffline ? "OFFLINE" : error.code,
        fields,
        uploadId,
        retryAfterSec: error.retryAfterSec,
      };
    }
    return { ok: false, code: "OFFLINE" };
  }
}
