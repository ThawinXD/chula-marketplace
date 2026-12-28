import "server-only";
import { randomUUID } from "node:crypto";
import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type {
  AdminAccessLogEntry,
  AdminAccessLogsQuery,
  AdminAnnouncement,
  AdminAnnouncementsQuery,
  AdminBanRequest,
  AdminDecidedReportItem,
  AdminItemDetail,
  AdminItemSummary,
  AdminItemsQuery,
  AdminLegalHoldRequest,
  AdminOpenReportGroup,
  AdminRemoveRequest,
  AdminResetProfileRequest,
  AdminUser,
  AdminUserDetail,
  AdminUsersQuery,
  Announcement,
  AnnouncementPatchRequest,
  AnnouncementRequest,
  ApiErrorBody,
  AuthLoginResponse,
  AvatarRequest,
  BrowseQuery,
  BrowseResponse,
  ContactReveal,
  ContactState,
  CreateReportRequest,
  DataExportResponse,
  DeleteAccountRequest,
  DeleteAccountResponse,
  EditRequest,
  EmailPreferences,
  EmailPreferencesPatch,
  EmailUnsubscribeRequest,
  EndItemRequest,
  ErrorCode,
  GoogleAuthRequest,
  HealthResponse,
  ItemDetail,
  MarkNotificationsReadRequest,
  MarkNotificationsReadResponse,
  MeResponse,
  MySalesResponse,
  MetaResponse,
  NotificationEmailRequest,
  NotificationEmailState,
  NotificationEmailVerify,
  NotificationsResponse,
  PolicyAckResponse,
  ProfileMutationResponse,
  ProfileUpdateRequest,
  PublishRequest,
  Quota,
  ReportCreatedResponse,
  SearchSuggestionsResponse,
  SellerItem,
  SellerTab,
  SessionInfo,
  TakedownCreateRequest,
  TakedownDecisionRequest,
  TakedownRequestItem,
  UploadSlotsRequest,
  UploadSlotsResponse,
} from "@chula-marketplace/shared";
import { getServerEnv } from "./env";

export interface ClientContext {
  ip?: string | null;
  ua?: string | null;
  country?: string | null;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | "OFFLINE" | "UNKNOWN";
  readonly details?: Record<string, unknown>;
  readonly retryAfterSec?: number;
  readonly isOffline: boolean;

  constructor(params: {
    status: number;
    code: ErrorCode | "OFFLINE" | "UNKNOWN";
    message: string;
    details?: Record<string, unknown>;
    retryAfterSec?: number;
    isOffline?: boolean;
  }) {
    super(params.message);
    this.name = "ApiError";
    this.status = params.status;
    this.code = params.code;
    this.details = params.details;
    this.retryAfterSec = params.retryAfterSec;
    this.isOffline = params.isOffline ?? false;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function extractClientContext(hdrs: Headers): ClientContext {
  const forwarded = hdrs.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    hdrs.get("x-real-ip")?.trim() ||
    null;
  const ua = hdrs.get("user-agent")?.trim() || null;
  const country = hdrs.get("x-vercel-ip-country")?.trim() || null;
  return { ip, ua, country };
}

function parseRetryAfter(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined;
  const seconds = Number(headerValue);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return undefined;
}

export interface ApiRequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  query?: Record<string, string | number | boolean | string[] | undefined | null>;
  body?: unknown;
  sessionToken?: string | null;
  /** Omit on cached/ISR server renders so the API treats them as server renders. */
  clientContext?: ClientContext | null;
  timeoutMs?: number;
  /** Defaults to 1 retry for idempotent GET requests and 0 for mutations. */
  retries?: number;
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  // Exclude uncached requests (and their randomUUID request IDs) from Partial Prefetching prerenders;
  // resolves immediately inside "use cache" scopes, Route Handlers, Server Actions, and real requests.
  await io();
  const env = getServerEnv();
  const method = options.method ?? "GET";
  const timeoutMs = options.timeoutMs ?? 5000;
  const maxRetries = options.retries ?? (method === "GET" ? 1 : 0);

  const url = new URL(`${env.API_BASE_URL}${path.startsWith("/") ? path : `/${path}`}`);
  if (options.query) {
    for (const [key, val] of Object.entries(options.query)) {
      if (val === undefined || val === null || val === "") continue;
      if (Array.isArray(val)) {
        if (val.length > 0) {
          url.searchParams.set(key, val.join(","));
        }
      } else {
        url.searchParams.set(key, String(val));
      }
    }
  }

  const headers = new Headers();
  headers.set("Accept", "application/json");
  headers.set("X-Request-Id", randomUUID());
  if (env.INTERNAL_API_TOKEN) {
    headers.set("X-Internal-Token", env.INTERNAL_API_TOKEN);
  }
  if (env.CF_ACCESS_CLIENT_ID && env.CF_ACCESS_CLIENT_SECRET) {
    headers.set("CF-Access-Client-Id", env.CF_ACCESS_CLIENT_ID);
    headers.set("CF-Access-Client-Secret", env.CF_ACCESS_CLIENT_SECRET);
  }
  if (options.sessionToken) {
    headers.set("Authorization", `Session ${options.sessionToken}`);
  }
  if (options.clientContext?.ip) {
    headers.set("X-Client-IP", options.clientContext.ip);
  }
  if (options.clientContext?.ua) {
    headers.set("X-Client-UA", options.clientContext.ua);
  }
  if (options.clientContext?.country) {
    headers.set("X-Client-Country", options.clientContext.country);
  }

  let serializedBody: string | undefined;
  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
    serializedBody = JSON.stringify(options.body);
  }

  let attempt = 0;
  while (true) {
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: serializedBody,
        cache: "no-store",
        signal: AbortSignal.timeout(timeoutMs),
      });

      if (response.ok) {
        if (response.status === 204) {
          return undefined as T;
        }
        const text = await response.text();
        if (!text) return undefined as T;
        return JSON.parse(text) as T;
      }

      const retryAfterSec = parseRetryAfter(response.headers.get("retry-after"));
      let parsedBody: Partial<ApiErrorBody> | null = null;
      try {
        parsedBody = (await response.json()) as Partial<ApiErrorBody>;
      } catch {
        parsedBody = null;
      }

      const code = parsedBody?.error?.code ?? "UNKNOWN";
      const message = parsedBody?.error?.message ?? `API error (${response.status})`;
      const details = parsedBody?.error?.details;

      if (response.status >= 500 && code !== "SEARCH_UNAVAILABLE" && attempt < maxRetries) {
        attempt += 1;
        continue;
      }

      throw new ApiError({
        status: response.status,
        code,
        message,
        details,
        retryAfterSec,
        isOffline: response.status === 502 || response.status === 504,
      });
    } catch (error) {
      unstable_rethrow(error);
      if (error instanceof ApiError) {
        throw error;
      }
      if (attempt < maxRetries) {
        attempt += 1;
        continue;
      }
      throw new ApiError({
        status: 503,
        code: "OFFLINE",
        message: error instanceof Error ? error.message : "API unreachable",
        isOffline: true,
      });
    }
  }
}

// ---------------------------------------------------------------------------
// Public & system endpoints
// ---------------------------------------------------------------------------

export function fetchMeta(options?: { timeoutMs?: number; retries?: number }): Promise<MetaResponse> {
  return apiRequest<MetaResponse>("/meta", {
    timeoutMs: options?.timeoutMs,
    retries: options?.retries,
  });
}

/** Search-box word and tag suggestions built from live listings (public, no personal data). */
export function fetchSearchSuggestions(options?: {
  timeoutMs?: number;
  retries?: number;
}): Promise<SearchSuggestionsResponse> {
  return apiRequest<SearchSuggestionsResponse>("/meta/search-suggestions", {
    timeoutMs: options?.timeoutMs,
    retries: options?.retries,
  });
}

export function fetchBrowseItems(
  query: Partial<BrowseQuery>,
  clientContext?: ClientContext | null,
): Promise<BrowseResponse> {
  return apiRequest<BrowseResponse>("/items", {
    query: {
      q: query.q,
      category: query.category,
      dorm: query.dorm,
      tags: query.tags,
      minPrice: query.minPrice,
      maxPrice: query.maxPrice,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
      purpose: query.purpose,
    },
    clientContext,
  });
}

export function fetchPublicItem(id: string): Promise<ItemDetail> {
  return apiRequest<ItemDetail>(`/items/${encodeURIComponent(id)}`);
}

export function recordItemView(id: string, clientContext: ClientContext): Promise<void> {
  return apiRequest<void>(`/items/${encodeURIComponent(id)}/views`, {
    method: "POST",
    clientContext,
  });
}

export function fetchHealth(options?: { timeoutMs?: number; retries?: number }): Promise<HealthResponse> {
  return apiRequest<HealthResponse>("/health", {
    timeoutMs: options?.timeoutMs ?? 3000,
    retries: options?.retries ?? 0,
  });
}

export function fetchCurrentAnnouncement(options?: {
  timeoutMs?: number;
  retries?: number;
}): Promise<Announcement | null> {
  return apiRequest<Announcement | null>("/announcements/current", {
    timeoutMs: options?.timeoutMs ?? 3000,
    retries: options?.retries ?? 0,
  });
}

// ---------------------------------------------------------------------------
// Auth & Me endpoints
// ---------------------------------------------------------------------------

export function postGoogleAuth(
  body: GoogleAuthRequest,
  clientContext: ClientContext,
  existingSessionToken?: string | null,
): Promise<AuthLoginResponse> {
  return apiRequest<AuthLoginResponse>("/auth/google", {
    method: "POST",
    body,
    clientContext,
    sessionToken: existingSessionToken,
  });
}

export function postLogout(sessionToken: string, clientContext: ClientContext): Promise<void> {
  return apiRequest<void>("/auth/logout", {
    method: "POST",
    sessionToken,
    clientContext,
  });
}

export function fetchMe(sessionToken: string, clientContext: ClientContext): Promise<MeResponse> {
  return apiRequest<MeResponse>("/me", {
    sessionToken,
    clientContext,
  });
}

export function postPolicyAcks(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<PolicyAckResponse> {
  return apiRequest<PolicyAckResponse>("/me/policy-acks", {
    method: "POST",
    sessionToken,
    clientContext,
  });
}

export function fetchMyItems(
  sessionToken: string,
  tab: SellerTab,
  clientContext: ClientContext,
): Promise<{ items: SellerItem[]; quota: Quota }> {
  return apiRequest<{ items: SellerItem[]; quota: Quota }>("/me/items", {
    query: { tab },
    sessionToken,
    clientContext,
  });
}

/** The seller's sales history (title, price and sold date of each sold listing), newest first. */
export function fetchMySales(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<MySalesResponse> {
  return apiRequest<MySalesResponse>("/me/sales", { sessionToken, clientContext });
}

/** Deletes one entry of the seller's own sales history. */
export function deleteMySale(
  sessionToken: string,
  saleId: string,
  clientContext: ClientContext,
): Promise<void> {
  return apiRequest<void>(`/me/sales/${encodeURIComponent(saleId)}`, {
    method: "DELETE",
    sessionToken,
    clientContext,
  });
}

export function fetchMyItem(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<SellerItem> {
  return apiRequest<SellerItem>(`/me/items/${encodeURIComponent(id)}`, {
    sessionToken,
    clientContext,
  });
}

// ---------------------------------------------------------------------------
// Uploads, Sell, Edit & Lifecycle
// ---------------------------------------------------------------------------

export function postUploadSlots(
  sessionToken: string,
  body: UploadSlotsRequest,
  clientContext: ClientContext,
): Promise<UploadSlotsResponse> {
  return apiRequest<UploadSlotsResponse>("/uploads", {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

export function deleteUpload(
  sessionToken: string,
  uploadId: string,
  clientContext: ClientContext,
): Promise<void> {
  return apiRequest<void>(`/uploads/${encodeURIComponent(uploadId)}`, {
    method: "DELETE",
    sessionToken,
    clientContext,
  });
}

export function postPublishItem(
  sessionToken: string,
  body: PublishRequest,
  clientContext: ClientContext,
): Promise<SellerItem> {
  return apiRequest<SellerItem>("/items", {
    method: "POST",
    body,
    sessionToken,
    clientContext,
    timeoutMs: 30_000, // server downloads and re-encodes every photo (up to 10, per the server's setting)
  });
}

export function patchEditItem(
  sessionToken: string,
  id: string,
  body: EditRequest,
  clientContext: ClientContext,
): Promise<SellerItem> {
  return apiRequest<SellerItem>(`/items/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
    sessionToken,
    clientContext,
    timeoutMs: 30_000, // re-encodes newly added photos, as publish does
  });
}

export function postRenewItem(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<{ expiresAt: string }> {
  return apiRequest<{ expiresAt: string }>(`/items/${encodeURIComponent(id)}/renew`, {
    method: "POST",
    sessionToken,
    clientContext,
  });
}

export function postEndItem(
  sessionToken: string,
  id: string,
  body: EndItemRequest,
  clientContext: ClientContext,
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/items/${encodeURIComponent(id)}/end`, {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

// ---------------------------------------------------------------------------
// Contact Reveal
// ---------------------------------------------------------------------------

export function fetchContactState(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<ContactState> {
  return apiRequest<ContactState>(`/items/${encodeURIComponent(id)}/contact-state`, {
    sessionToken,
    clientContext,
    retries: 0,
  });
}

export function fetchContactReveal(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<ContactReveal> {
  return apiRequest<ContactReveal>(`/items/${encodeURIComponent(id)}/contact`, {
    sessionToken,
    clientContext,
    retries: 0,
  });
}

// ---------------------------------------------------------------------------
// Reports
// ---------------------------------------------------------------------------

export function postItemReport(
  sessionToken: string,
  itemId: string,
  body: CreateReportRequest,
  clientContext: ClientContext,
): Promise<ReportCreatedResponse> {
  return apiRequest<ReportCreatedResponse>(`/items/${encodeURIComponent(itemId)}/reports`, {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

// ---------------------------------------------------------------------------
// Account, Profile, Sessions, Export & Erasure
// ---------------------------------------------------------------------------

export function patchMyProfile(
  sessionToken: string,
  body: ProfileUpdateRequest,
  clientContext: ClientContext,
): Promise<ProfileMutationResponse> {
  return apiRequest<ProfileMutationResponse>("/me/profile", {
    method: "PATCH",
    body,
    sessionToken,
    clientContext,
  });
}

export function putMyAvatar(
  sessionToken: string,
  body: AvatarRequest,
  clientContext: ClientContext,
): Promise<ProfileMutationResponse> {
  return apiRequest<ProfileMutationResponse>("/me/avatar", {
    method: "PUT",
    body,
    sessionToken,
    clientContext,
    timeoutMs: 15_000,
  });
}

export function deleteMyAvatar(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<ProfileMutationResponse> {
  return apiRequest<ProfileMutationResponse>("/me/avatar", {
    method: "DELETE",
    sessionToken,
    clientContext,
  });
}

export function fetchMySessions(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<{ sessions: SessionInfo[] }> {
  return apiRequest<{ sessions: SessionInfo[] }>("/me/sessions", {
    sessionToken,
    clientContext,
  });
}

export function deleteOtherSessions(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<void> {
  return apiRequest<void>("/me/sessions", {
    method: "DELETE",
    sessionToken,
    clientContext,
  });
}

export function deleteMySession(
  sessionToken: string,
  sessionId: string,
  clientContext: ClientContext,
): Promise<void> {
  return apiRequest<void>(`/me/sessions/${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
    sessionToken,
    clientContext,
  });
}

export function fetchMyDataExport(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<DataExportResponse> {
  return apiRequest<DataExportResponse>("/me/export", {
    sessionToken,
    clientContext,
    timeoutMs: 15_000,
    retries: 0,
  });
}

export function deleteMyAccount(
  sessionToken: string,
  body: DeleteAccountRequest,
  clientContext: ClientContext,
): Promise<DeleteAccountResponse> {
  return apiRequest<DeleteAccountResponse>("/me", {
    method: "DELETE",
    body,
    sessionToken,
    clientContext,
    timeoutMs: 15_000,
  });
}

export function patchEmailPreferences(
  sessionToken: string,
  body: EmailPreferencesPatch,
  clientContext: ClientContext,
): Promise<{ emailPreferences: EmailPreferences }> {
  return apiRequest<{ emailPreferences: EmailPreferences }>("/me/email-preferences", {
    method: "PATCH",
    body,
    sessionToken,
    clientContext,
  });
}

export function postNotificationEmail(
  sessionToken: string,
  body: NotificationEmailRequest,
  clientContext: ClientContext,
): Promise<NotificationEmailState> {
  return apiRequest<NotificationEmailState>("/me/notification-email", {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

export function postNotificationEmailVerify(
  sessionToken: string,
  body: NotificationEmailVerify,
  clientContext: ClientContext,
): Promise<NotificationEmailState> {
  return apiRequest<NotificationEmailState>("/me/notification-email/verify", {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

export function deleteNotificationEmail(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<NotificationEmailState> {
  return apiRequest<NotificationEmailState>("/me/notification-email", {
    method: "DELETE",
    sessionToken,
    clientContext,
  });
}

export function fetchMyNotifications(
  sessionToken: string,
  clientContext: ClientContext,
): Promise<NotificationsResponse> {
  return apiRequest<NotificationsResponse>("/me/notifications", {
    sessionToken,
    clientContext,
  });
}

export function postMarkNotificationsRead(
  sessionToken: string,
  body: MarkNotificationsReadRequest,
  clientContext: ClientContext,
): Promise<MarkNotificationsReadResponse> {
  return apiRequest<MarkNotificationsReadResponse>("/me/notifications/read", {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

/** Public: the signed token in the email link stands in for a session. Responds 204, or 403 FORBIDDEN. */
export function postEmailUnsubscribe(
  body: EmailUnsubscribeRequest,
  clientContext: ClientContext,
): Promise<void> {
  return apiRequest<void>("/email/unsubscribe", {
    method: "POST",
    body,
    clientContext,
  });
}

// ---------------------------------------------------------------------------
// Admin Console
// ---------------------------------------------------------------------------

export function fetchAdminReports(
  sessionToken: string,
  status: "OPEN" | "DECIDED",
  clientContext: ClientContext,
): Promise<{ open?: AdminOpenReportGroup[]; decided?: AdminDecidedReportItem[] }> {
  return apiRequest<{ open?: AdminOpenReportGroup[]; decided?: AdminDecidedReportItem[] }>(
    "/admin/reports",
    {
      query: { status },
      sessionToken,
      clientContext,
    },
  );
}

export function fetchAdminItems(
  sessionToken: string,
  query: Partial<AdminItemsQuery>,
  clientContext: ClientContext,
): Promise<{ items: AdminItemSummary[] }> {
  return apiRequest<{ items: AdminItemSummary[] }>("/admin/items", {
    query: {
      q: query.q,
      phase: query.phase,
      held: query.held,
    },
    sessionToken,
    clientContext,
  });
}

export function fetchAdminItem(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<AdminItemDetail> {
  return apiRequest<AdminItemDetail>(`/admin/items/${encodeURIComponent(id)}`, {
    sessionToken,
    clientContext,
  });
}

export function postAdminRestoreItem(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/admin/items/${encodeURIComponent(id)}/restore`, {
    method: "POST",
    sessionToken,
    clientContext,
  });
}

export function postAdminRemoveItem(
  sessionToken: string,
  id: string,
  body: AdminRemoveRequest,
  clientContext: ClientContext,
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/admin/items/${encodeURIComponent(id)}/remove`, {
    method: "POST",
    body,
    sessionToken,
    clientContext,
    timeoutMs: 15_000,
  });
}

export function postAdminLegalHold(
  sessionToken: string,
  id: string,
  body: AdminLegalHoldRequest,
  clientContext: ClientContext,
): Promise<{ ok: true }> {
  return apiRequest<{ ok: true }>(`/admin/items/${encodeURIComponent(id)}/legal-hold`, {
    method: "POST",
    body,
    sessionToken,
    clientContext,
    timeoutMs: 15_000,
  });
}

export function fetchAdminUsers(
  sessionToken: string,
  query: Partial<AdminUsersQuery>,
  clientContext: ClientContext,
): Promise<{ users: AdminUser[] }> {
  return apiRequest<{ users: AdminUser[] }>("/admin/users", {
    query: {
      q: query.q,
      status: query.status,
    },
    sessionToken,
    clientContext,
  });
}

export function fetchAdminUser(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<AdminUserDetail> {
  return apiRequest<AdminUserDetail>(`/admin/users/${encodeURIComponent(id)}`, {
    sessionToken,
    clientContext,
  });
}

export function postAdminBanUser(
  sessionToken: string,
  id: string,
  body: AdminBanRequest,
  clientContext: ClientContext,
): Promise<{ ok: true; removedItemIds: string[] }> {
  return apiRequest<{ ok: true; removedItemIds: string[] }>(
    `/admin/users/${encodeURIComponent(id)}/ban`,
    {
      method: "POST",
      body,
      sessionToken,
      clientContext,
      timeoutMs: 15_000,
    },
  );
}

export function postAdminResetUserProfile(
  sessionToken: string,
  id: string,
  body: AdminResetProfileRequest,
  clientContext: ClientContext,
): Promise<{ ok: true; liveItemIds: string[] }> {
  return apiRequest<{ ok: true; liveItemIds: string[] }>(
    `/admin/users/${encodeURIComponent(id)}/reset-profile`,
    {
      method: "POST",
      body,
      sessionToken,
      clientContext,
      timeoutMs: 15_000,
    },
  );
}

export function fetchAdminTakedowns(
  sessionToken: string,
  status: "PENDING" | "DECIDED",
  clientContext: ClientContext,
): Promise<{ takedowns: TakedownRequestItem[] }> {
  return apiRequest<{ takedowns: TakedownRequestItem[] }>("/admin/takedowns", {
    query: { status },
    sessionToken,
    clientContext,
  });
}

export function postAdminTakedown(
  sessionToken: string,
  body: TakedownCreateRequest,
  clientContext: ClientContext,
): Promise<TakedownRequestItem> {
  return apiRequest<TakedownRequestItem>("/admin/takedowns", {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

export function postAdminTakedownDecision(
  sessionToken: string,
  id: string,
  body: TakedownDecisionRequest,
  clientContext: ClientContext,
): Promise<TakedownRequestItem> {
  return apiRequest<TakedownRequestItem>(`/admin/takedowns/${encodeURIComponent(id)}/decision`, {
    method: "POST",
    body,
    sessionToken,
    clientContext,
    timeoutMs: 15_000,
  });
}

export function fetchAdminAnnouncements(
  sessionToken: string,
  tab: AdminAnnouncementsQuery["tab"],
  clientContext: ClientContext,
): Promise<{ announcements: AdminAnnouncement[] }> {
  return apiRequest<{ announcements: AdminAnnouncement[] }>("/admin/announcements", {
    query: { tab },
    sessionToken,
    clientContext,
  });
}

export function postAdminAnnouncement(
  sessionToken: string,
  body: AnnouncementRequest,
  clientContext: ClientContext,
): Promise<AdminAnnouncement> {
  return apiRequest<AdminAnnouncement>("/admin/announcements", {
    method: "POST",
    body,
    sessionToken,
    clientContext,
  });
}

export function patchAdminAnnouncement(
  sessionToken: string,
  id: string,
  body: AnnouncementPatchRequest,
  clientContext: ClientContext,
): Promise<AdminAnnouncement> {
  return apiRequest<AdminAnnouncement>(`/admin/announcements/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body,
    sessionToken,
    clientContext,
  });
}

export function postAdminEndAnnouncement(
  sessionToken: string,
  id: string,
  clientContext: ClientContext,
): Promise<AdminAnnouncement> {
  return apiRequest<AdminAnnouncement>(`/admin/announcements/${encodeURIComponent(id)}/end`, {
    method: "POST",
    sessionToken,
    clientContext,
  });
}

export function fetchAdminAccessLogs(
  sessionToken: string,
  query: AdminAccessLogsQuery,
  clientContext: ClientContext,
): Promise<{ logs: AdminAccessLogEntry[] }> {
  return apiRequest<{ logs: AdminAccessLogEntry[] }>("/admin/access-logs", {
    query: {
      actorId: query.actorId,
      targetId: query.targetId,
      eventType: query.eventType,
      from: query.from,
      to: query.to,
      purpose: query.purpose,
      limit: query.limit,
    },
    sessionToken,
    clientContext,
    retries: 0,
  });
}
