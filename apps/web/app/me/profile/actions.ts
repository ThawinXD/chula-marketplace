"use server";

import {
  AvatarRequestSchema,
  ProfileUpdateRequestSchema,
  type ErrorCode,
  type ProfileMutationResponse,
  type ProfileUpdateRequest,
} from "@chula-marketplace/shared";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import {
  deleteMyAvatar,
  isApiError,
  patchMyProfile,
  putMyAvatar,
} from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type ProfileActionResult =
  | { ok: true; data: ProfileMutationResponse }
  | {
      ok: false;
      code: ErrorCode | "OFFLINE" | "UNKNOWN";
      fields?: Record<string, string>;
      retryAfterSec?: number;
    };

function revalidateSellerCaches(liveItemIds: readonly string[]) {
  for (const id of liveItemIds) {
    updateTag(`item:${id}`);
  }
  updateTag("browse");
}

function handleProfileError(
  error: unknown,
  cookieStore: Awaited<ReturnType<typeof cookies>>,
): ProfileActionResult {
  if (isApiError(error)) {
    if (error.status === 401) {
      clearSessionCookies(cookieStore);
    }
    const rawFields = error.details?.fields;
    const fields =
      rawFields && typeof rawFields === "object"
        ? (rawFields as Record<string, string>)
        : undefined;
    return {
      ok: false,
      code: error.isOffline ? "OFFLINE" : error.code,
      fields,
      retryAfterSec: error.retryAfterSec,
    };
  }
  return { ok: false, code: "OFFLINE" };
}

export async function updateProfileAction(
  input: ProfileUpdateRequest,
): Promise<ProfileActionResult> {
  const parsed = ProfileUpdateRequestSchema.safeParse(input);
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
    const data = await patchMyProfile(token, parsed.data, client);
    revalidateSellerCaches(data.liveItemIds);
    return { ok: true, data };
  } catch (error) {
    return handleProfileError(error, await cookies());
  }
}

export async function setAvatarAction(uploadId: string): Promise<ProfileActionResult> {
  const parsed = AvatarRequestSchema.safeParse({ uploadId });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const data = await putMyAvatar(token, parsed.data, client);
    revalidateSellerCaches(data.liveItemIds);
    return { ok: true, data };
  } catch (error) {
    return handleProfileError(error, await cookies());
  }
}

export async function removeAvatarAction(): Promise<ProfileActionResult> {
  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();

  try {
    const data = await deleteMyAvatar(token, client);
    revalidateSellerCaches(data.liveItemIds);
    return { ok: true, data };
  } catch (error) {
    return handleProfileError(error, await cookies());
  }
}
