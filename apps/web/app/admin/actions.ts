"use server";

import {
  AdminAccessLogsQuerySchema,
  AdminBanRequestSchema,
  AdminItemsQuerySchema,
  AdminLegalHoldRequestSchema,
  AdminRemoveRequestSchema,
  AdminResetProfileRequestSchema,
  AdminUsersQuerySchema,
  AnnouncementPatchRequestSchema,
  AnnouncementRequestSchema,
  TakedownCreateRequestSchema,
  TakedownDecisionRequestSchema,
  UuidSchema,
  type AdminAccessLogEntry,
  type AdminAccessLogsQuery,
  type AdminAnnouncement,
  type AdminBanRequest,
  type AdminItemDetail,
  type AdminItemSummary,
  type AdminItemsQuery,
  type AdminLegalHoldRequest,
  type AdminUser,
  type AdminUserDetail,
  type AdminUsersQuery,
  type AnnouncementPatchRequest,
  type AnnouncementRequest,
  type ErrorCode,
  type ProfileResetReason,
  type ReportReason,
  type TakedownCreateRequest,
  type TakedownDecisionRequest,
  type TakedownRequestItem,
} from "@chula-marketplace/shared";
import { revalidatePath, updateTag } from "next/cache";
import { cookies } from "next/headers";
import {
  fetchAdminAccessLogs,
  fetchAdminItem,
  fetchAdminItems,
  fetchAdminUser,
  fetchAdminUsers,
  fetchMe,
  isApiError,
  patchAdminAnnouncement,
  postAdminAnnouncement,
  postAdminBanUser,
  postAdminEndAnnouncement,
  postAdminLegalHold,
  postAdminRemoveItem,
  postAdminResetUserProfile,
  postAdminRestoreItem,
  postAdminTakedown,
  postAdminTakedownDecision,
  type ClientContext,
} from "@/lib/api-client";
import { getRequestClientContext, getSessionToken } from "@/lib/auth";
import { clearSessionCookies } from "@/lib/cookies";

export type AdminActionResult<T = void> =
  | { ok: true; data: T }
  | {
      ok: false;
      code: ErrorCode | "OFFLINE" | "UNKNOWN";
      details?: Record<string, unknown>;
    };

async function requireAdminSession(): Promise<
  | { ok: true; adminId: string; token: string; client: ClientContext }
  | { ok: false; code: ErrorCode | "OFFLINE" | "UNKNOWN" }
> {
  const token = await getSessionToken();
  if (!token) {
    return { ok: false, code: "UNAUTHENTICATED" };
  }
  const client = await getRequestClientContext();
  try {
    const me = await fetchMe(token, client);
    if (me.role !== "ADMIN") {
      return { ok: false, code: "FORBIDDEN" };
    }
    if (me.needsPolicyAck) {
      return { ok: false, code: "POLICY_ACK_REQUIRED" };
    }
    return { ok: true, adminId: me.id, token, client };
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 401) {
        clearSessionCookies(await cookies());
        return { ok: false, code: "UNAUTHENTICATED" };
      }
      return {
        ok: false,
        code: error.isOffline ? "OFFLINE" : error.code,
      };
    }
    return { ok: false, code: "OFFLINE" };
  }
}

function mapAdminError(error: unknown): AdminActionResult<never> {
  if (isApiError(error)) {
    return {
      ok: false,
      code: error.isOffline ? "OFFLINE" : error.code,
      details: error.details,
    };
  }
  return { ok: false, code: "OFFLINE" };
}

function revalidateListingTags(itemIds: readonly string[]) {
  for (const id of itemIds) {
    if (UuidSchema.safeParse(id).success) {
      updateTag(`item:${id}`);
    }
  }
  updateTag("browse");
  updateTag("meta");
  updateTag("search-suggestions");
  revalidatePath("/admin", "layout");
}

// ---------------------------------------------------------------------------
// Reports & Listing Moderation
// ---------------------------------------------------------------------------

export async function restoreAdminItemAction(itemId: string): Promise<AdminActionResult> {
  if (!UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    await postAdminRestoreItem(auth.token, itemId, auth.client);
    revalidateListingTags([itemId]);
    return { ok: true, data: undefined };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function removeAdminItemAction(input: {
  itemId: string;
  sellerId: string;
  reason: ReportReason;
  banSeller: boolean;
  legalHold: boolean;
  alreadyHeld?: boolean;
}): Promise<AdminActionResult<{ removedItemIds: string[] }>> {
  if (!UuidSchema.safeParse(input.itemId).success || !UuidSchema.safeParse(input.sellerId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const removePayload = AdminRemoveRequestSchema.safeParse({
    reason: input.reason,
    ...(input.legalHold ? { legalHold: true } : {}),
  });
  if (!removePayload.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    if (input.banSeller) {
      if (input.sellerId === auth.adminId) {
        return { ok: false, code: "FORBIDDEN" };
      }
      const banBody = AdminBanRequestSchema.safeParse({
        reason: removePayload.data.reason,
        legalHold: input.legalHold,
      });
      if (!banBody.success) {
        return { ok: false, code: "VALIDATION_FAILED" };
      }
      const res = await postAdminBanUser(auth.token, input.sellerId, banBody.data, auth.client);
      const touched = Array.from(new Set([input.itemId, ...res.removedItemIds]));
      revalidateListingTags(touched);
      return { ok: true, data: { removedItemIds: touched } };
    }

    await postAdminRemoveItem(auth.token, input.itemId, removePayload.data, auth.client);
    revalidateListingTags([input.itemId]);
    return { ok: true, data: { removedItemIds: [input.itemId] } };
  } catch (error) {
    return mapAdminError(error);
  }
}

// ---------------------------------------------------------------------------
// Items & Legal Holds
// ---------------------------------------------------------------------------

export async function queryAdminItemsAction(
  query: AdminItemsQuery,
): Promise<AdminActionResult<{ items: AdminItemSummary[] }>> {
  const parsed = AdminItemsQuerySchema.safeParse({
    ...query,
    // The schema reads URL text ("true"/"false"); the page passes the legal-hold filter as a boolean.
    held: query.held === undefined ? undefined : String(query.held),
  });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const res = await fetchAdminItems(auth.token, parsed.data, auth.client);
    return { ok: true, data: res };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function fetchAdminItemDetailAction(
  itemId: string,
): Promise<AdminActionResult<AdminItemDetail>> {
  if (!UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const item = await fetchAdminItem(auth.token, itemId, auth.client);
    return { ok: true, data: item };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function setAdminLegalHoldAction(
  itemId: string,
  body: AdminLegalHoldRequest,
): Promise<AdminActionResult> {
  if (!UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = AdminLegalHoldRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }

  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    await postAdminLegalHold(auth.token, itemId, parsed.data, auth.client);
    revalidateListingTags([itemId]);
    return { ok: true, data: undefined };
  } catch (error) {
    return mapAdminError(error);
  }
}

// ---------------------------------------------------------------------------
// Users Moderation
// ---------------------------------------------------------------------------

export async function queryAdminUsersAction(
  query: AdminUsersQuery,
): Promise<AdminActionResult<{ users: AdminUser[] }>> {
  const parsed = AdminUsersQuerySchema.safeParse(query);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const res = await fetchAdminUsers(auth.token, parsed.data, auth.client);
    return { ok: true, data: res };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function fetchAdminUserDetailAction(
  userId: string,
): Promise<AdminActionResult<AdminUserDetail>> {
  if (!UuidSchema.safeParse(userId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const detail = await fetchAdminUser(auth.token, userId, auth.client);
    return { ok: true, data: detail };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function banAdminUserAction(
  userId: string,
  body: AdminBanRequest,
): Promise<AdminActionResult<{ removedItemIds: string[] }>> {
  if (!UuidSchema.safeParse(userId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = AdminBanRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;
  if (userId === auth.adminId) {
    return { ok: false, code: "FORBIDDEN" };
  }

  try {
    const res = await postAdminBanUser(auth.token, userId, parsed.data, auth.client);
    revalidateListingTags(res.removedItemIds);
    return { ok: true, data: { removedItemIds: res.removedItemIds } };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function resetAdminUserProfileAction(
  userId: string,
  reason: ProfileResetReason,
): Promise<AdminActionResult<{ liveItemIds: string[] }>> {
  if (!UuidSchema.safeParse(userId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = AdminResetProfileRequestSchema.safeParse({ reason });
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const res = await postAdminResetUserProfile(auth.token, userId, parsed.data, auth.client);
    revalidateListingTags(res.liveItemIds);
    return { ok: true, data: { liveItemIds: res.liveItemIds } };
  } catch (error) {
    return mapAdminError(error);
  }
}

// ---------------------------------------------------------------------------
// Takedown Register
// ---------------------------------------------------------------------------

export async function createAdminTakedownAction(
  body: TakedownCreateRequest,
): Promise<AdminActionResult<TakedownRequestItem>> {
  const parsed = TakedownCreateRequestSchema.safeParse(body);
  if (!parsed.success) {
    const refErr = parsed.error.issues.some((i) => i.path.includes("reference"));
    return {
      ok: false,
      code: "VALIDATION_FAILED",
      details: refErr ? { field: "reference" } : undefined,
    };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const created = await postAdminTakedown(auth.token, parsed.data, auth.client);
    revalidatePath("/admin", "layout");
    return { ok: true, data: created };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function decideAdminTakedownAction(
  takedownId: string,
  itemId: string,
  body: TakedownDecisionRequest,
): Promise<AdminActionResult<TakedownRequestItem>> {
  if (!UuidSchema.safeParse(takedownId).success || !UuidSchema.safeParse(itemId).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = TakedownDecisionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const decided = await postAdminTakedownDecision(auth.token, takedownId, parsed.data, auth.client);
    if (parsed.data.decision === "REMOVE") {
      const targetItemId =
        decided.itemId && UuidSchema.safeParse(decided.itemId).success
          ? decided.itemId
          : itemId;
      revalidateListingTags([targetItemId]);
    } else {
      revalidatePath("/admin", "layout");
    }
    return { ok: true, data: decided };
  } catch (error) {
    return mapAdminError(error);
  }
}

// ---------------------------------------------------------------------------
// Site Announcements
// ---------------------------------------------------------------------------

export async function createAdminAnnouncementAction(
  body: AnnouncementRequest,
): Promise<AdminActionResult<AdminAnnouncement>> {
  const parsed = AnnouncementRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const created = await postAdminAnnouncement(auth.token, parsed.data, auth.client);
    revalidatePath("/admin", "layout");
    return { ok: true, data: created };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function updateAdminAnnouncementAction(
  id: string,
  body: AnnouncementPatchRequest,
): Promise<AdminActionResult<AdminAnnouncement>> {
  if (!UuidSchema.safeParse(id).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const parsed = AnnouncementPatchRequestSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const updated = await patchAdminAnnouncement(auth.token, id, parsed.data, auth.client);
    revalidatePath("/admin", "layout");
    return { ok: true, data: updated };
  } catch (error) {
    return mapAdminError(error);
  }
}

export async function endAdminAnnouncementAction(
  id: string,
): Promise<AdminActionResult<AdminAnnouncement>> {
  if (!UuidSchema.safeParse(id).success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const ended = await postAdminEndAnnouncement(auth.token, id, auth.client);
    revalidatePath("/admin", "layout");
    return { ok: true, data: ended };
  } catch (error) {
    return mapAdminError(error);
  }
}

// ---------------------------------------------------------------------------
// Access Logs
// ---------------------------------------------------------------------------

export async function queryAdminAccessLogsAction(
  query: AdminAccessLogsQuery,
): Promise<AdminActionResult<{ logs: AdminAccessLogEntry[] }>> {
  const parsed = AdminAccessLogsQuerySchema.safeParse(query);
  if (!parsed.success) {
    return { ok: false, code: "VALIDATION_FAILED" };
  }
  const auth = await requireAdminSession();
  if (!auth.ok) return auth;

  try {
    const res = await fetchAdminAccessLogs(auth.token, parsed.data, auth.client);
    return { ok: true, data: res };
  } catch (error) {
    return mapAdminError(error);
  }
}
