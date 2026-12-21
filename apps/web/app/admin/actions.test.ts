import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME } from "@/lib/cookies";

const ITEM_ID = "0b0c7a52-5d0e-4a8e-9f3b-2f6d1c9e8a41";
const SELLER_ID = "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d";
const TAKEDOWN_ID = "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d6e";
const EXTRA_ITEM_ID = "3c4d5e6f-7a8b-4c9d-ae0f-2a3b4c5d6e7f";

const { cacheMock, cookieMap, cookieSetMock, cookieDeleteMock, apiMock } = vi.hoisted(() => ({
  cacheMock: { updateTag: vi.fn(), revalidatePath: vi.fn() },
  cookieMap: new Map<string, string>(),
  cookieSetMock: vi.fn(),
  cookieDeleteMock: vi.fn(),
  apiMock: {
    fetchMe: vi.fn(),
    fetchAdminItems: vi.fn(),
    fetchAdminItem: vi.fn(),
    fetchAdminUsers: vi.fn(),
    fetchAdminUser: vi.fn(),
    fetchAdminAccessLogs: vi.fn(),
    postAdminRestoreItem: vi.fn(),
    postAdminRemoveItem: vi.fn(),
    postAdminLegalHold: vi.fn(),
    postAdminBanUser: vi.fn(),
    postAdminResetUserProfile: vi.fn(),
    postAdminTakedown: vi.fn(),
    postAdminTakedownDecision: vi.fn(),
    postAdminAnnouncement: vi.fn(),
    patchAdminAnnouncement: vi.fn(),
    postAdminEndAnnouncement: vi.fn(),
    isApiError: (err: unknown): err is { status: number; code: string; isOffline: boolean; details?: Record<string, unknown> } =>
      typeof err === "object" && err !== null && "code" in err,
  },
}));

vi.mock("next/cache", () => cacheMock);
vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: cookieSetMock,
    delete: cookieDeleteMock,
    get: (name: string) => {
      const value = cookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
  }),
}));
vi.mock("@/lib/auth", () => ({
  getSessionToken: async () => cookieMap.get(SESSION_COOKIE_NAME) ?? null,
  getRequestClientContext: async () => ({ ip: "127.0.0.1", ua: "Vitest", country: "TH" }),
}));
vi.mock("@/lib/api-client", () => apiMock);

import {
  banAdminUserAction,
  createAdminTakedownAction,
  decideAdminTakedownAction,
  queryAdminAccessLogsAction,
  queryAdminItemsAction,
  removeAdminItemAction,
  restoreAdminItemAction,
} from "./actions";

describe("admin actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookieMap.clear();

    apiMock.postAdminLegalHold.mockResolvedValue({ ok: true });
    apiMock.postAdminRemoveItem.mockResolvedValue({ ok: true });
  });

  it("accepts the legal-hold filter as a boolean and sends it to the API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "admin-sess");
    apiMock.fetchMe.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    apiMock.fetchAdminItems.mockResolvedValue({ items: [] });

    for (const held of [true, false]) {
      const res = await queryAdminItemsAction({ held });
      expect(res).toEqual({ ok: true, data: { items: [] } });
      expect(apiMock.fetchAdminItems).toHaveBeenLastCalledWith(
        "admin-sess",
        expect.objectContaining({ held }),
        expect.anything(),
      );
    }
    const underReview = await queryAdminItemsAction({ phase: "UNDER_REVIEW" });
    expect(underReview.ok).toBe(true);
  });

  it("maps guests/401 to UNAUTHENTICATED, unacked policy to POLICY_ACK_REQUIRED, and non-admins to FORBIDDEN", async () => {
    const guestRes = await restoreAdminItemAction(ITEM_ID);
    expect(guestRes).toEqual({ ok: false, code: "UNAUTHENTICATED" });
    expect(apiMock.fetchMe).not.toHaveBeenCalled();

    cookieMap.set(SESSION_COOKIE_NAME, "expired-sess");
    apiMock.fetchMe.mockRejectedValueOnce({ status: 401, code: "UNAUTHENTICATED", isOffline: false });
    const expiredRes = await restoreAdminItemAction(ITEM_ID);
    expect(expiredRes).toEqual({ ok: false, code: "UNAUTHENTICATED" });
    expect(cookieSetMock).toHaveBeenCalled();

    cookieMap.set(SESSION_COOKIE_NAME, "user-sess");
    apiMock.fetchMe.mockResolvedValueOnce({ id: SELLER_ID, role: "USER" });
    const userRes = await restoreAdminItemAction(ITEM_ID);
    expect(userRes).toEqual({ ok: false, code: "FORBIDDEN" });

    cookieMap.set(SESSION_COOKIE_NAME, "admin-unacked");
    apiMock.fetchMe.mockResolvedValueOnce({ id: "admin-1", role: "ADMIN", needsPolicyAck: true });
    const policyRes = await restoreAdminItemAction(ITEM_ID);
    expect(policyRes).toEqual({ ok: false, code: "POLICY_ACK_REQUIRED" });
    expect(apiMock.postAdminRestoreItem).not.toHaveBeenCalled();
  });

  it("removes listing with atomic legalHold flag and revalidates search suggestions", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "admin-sess");
    apiMock.fetchMe.mockResolvedValue({ id: "admin-1", role: "ADMIN" });

    const res = await removeAdminItemAction({
      itemId: ITEM_ID,
      sellerId: SELLER_ID,
      reason: "SCAM",
      banSeller: false,
      legalHold: true,
      alreadyHeld: false,
    });

    expect(res).toEqual({ ok: true, data: { removedItemIds: [ITEM_ID] } });
    expect(apiMock.postAdminLegalHold).not.toHaveBeenCalled();
    expect(apiMock.postAdminRemoveItem).toHaveBeenCalledWith(
      "admin-sess",
      ITEM_ID,
      { reason: "SCAM", legalHold: true },
      expect.any(Object),
    );
    expect(cacheMock.updateTag).toHaveBeenCalledWith(`item:${ITEM_ID}`);
    expect(cacheMock.updateTag).toHaveBeenCalledWith("browse");
    expect(cacheMock.updateTag).toHaveBeenCalledWith("meta");
    expect(cacheMock.updateTag).toHaveBeenCalledWith("search-suggestions");
    expect(cacheMock.revalidatePath).toHaveBeenCalledWith("/admin", "layout");
  });

  it("bans seller and revalidates all removedItemIds when banSeller=true", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "admin-sess");
    apiMock.fetchMe.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    apiMock.postAdminBanUser.mockResolvedValue({
      ok: true,
      removedItemIds: [ITEM_ID, EXTRA_ITEM_ID],
    });

    const res = await removeAdminItemAction({
      itemId: ITEM_ID,
      sellerId: SELLER_ID,
      reason: "SCAM",
      banSeller: true,
      legalHold: true,
      alreadyHeld: false,
    });

    expect(res).toEqual({
      ok: true,
      data: { removedItemIds: [ITEM_ID, EXTRA_ITEM_ID] },
    });
    expect(apiMock.postAdminRemoveItem).not.toHaveBeenCalled();
    expect(cacheMock.updateTag).toHaveBeenCalledWith(`item:${ITEM_ID}`);
    expect(cacheMock.updateTag).toHaveBeenCalledWith(`item:${EXTRA_ITEM_ID}`);
    expect(cacheMock.updateTag).toHaveBeenCalledWith("browse");
    expect(cacheMock.updateTag).toHaveBeenCalledWith("meta");
  });

  it("rejects takedown references containing email or phone PII before hitting API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "admin-sess");
    apiMock.fetchMe.mockResolvedValue({ id: "admin-1", role: "ADMIN" });

    const res = await createAdminTakedownAction({
      itemId: ITEM_ID,
      receivedAt: "2026-12-15T03:00:00.000Z",
      channel: "EMAIL",
      requester: "RIGHTS_HOLDER",
      grounds: "IP_INFRINGEMENT",
      reference: "sender@example.com ขอให้ลบประกาศ",
    });

    expect(res).toEqual({
      ok: false,
      code: "VALIDATION_FAILED",
      details: { field: "reference" },
    });
    expect(apiMock.postAdminTakedown).not.toHaveBeenCalled();
  });

  it("revalidates listing and browse caches only when takedown decision is REMOVE", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "admin-sess");
    apiMock.fetchMe.mockResolvedValue({ id: "admin-1", role: "ADMIN" });
    apiMock.postAdminTakedownDecision.mockResolvedValue({ id: TAKEDOWN_ID });

    await decideAdminTakedownAction(TAKEDOWN_ID, ITEM_ID, {
      decision: "REJECT",
      rejectReason: "NOT_UNLAWFUL",
    });
    expect(cacheMock.updateTag).not.toHaveBeenCalled();
    expect(cacheMock.revalidatePath).toHaveBeenCalledWith("/admin", "layout");

    vi.clearAllMocks();
    apiMock.postAdminTakedownDecision.mockResolvedValue({
      id: TAKEDOWN_ID,
      itemId: EXTRA_ITEM_ID,
    });
    await decideAdminTakedownAction(TAKEDOWN_ID, ITEM_ID, { decision: "REMOVE" });
    expect(cacheMock.updateTag).toHaveBeenCalledWith(`item:${EXTRA_ITEM_ID}`);
    expect(cacheMock.updateTag).toHaveBeenCalledWith("browse");
    expect(cacheMock.updateTag).toHaveBeenCalledWith("meta");

    vi.clearAllMocks();
    const invalidItemRes = await decideAdminTakedownAction(TAKEDOWN_ID, "not-a-uuid", {
      decision: "REMOVE",
    });
    expect(invalidItemRes).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(apiMock.postAdminTakedownDecision).not.toHaveBeenCalled();
    expect(cacheMock.updateTag).not.toHaveBeenCalled();
  });

  it("validates access-log 31-day date range before querying API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "admin-sess");
    apiMock.fetchMe.mockResolvedValue({ id: "admin-1", role: "ADMIN" });

    const res = await queryAdminAccessLogsAction({
      from: "2026-11-01T00:00:00.000Z",
      to: "2026-12-15T23:59:59.000Z",
      purpose: "REPORT_REVIEW",
      limit: 100,
    });

    expect(res).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(apiMock.fetchAdminAccessLogs).not.toHaveBeenCalled();
  });

  it("rejects banning the current admin account before calling postAdminBanUser", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "admin-sess");
    apiMock.fetchMe.mockResolvedValue({ id: SELLER_ID, role: "ADMIN" });

    const directBan = await banAdminUserAction(SELLER_ID, { reason: "SCAM" });
    expect(directBan).toEqual({ ok: false, code: "FORBIDDEN" });

    const removeWithBan = await removeAdminItemAction({
      itemId: ITEM_ID,
      sellerId: SELLER_ID,
      reason: "SCAM",
      banSeller: true,
      legalHold: false,
      alreadyHeld: false,
    });
    expect(removeWithBan).toEqual({ ok: false, code: "FORBIDDEN" });
    expect(apiMock.postAdminBanUser).not.toHaveBeenCalled();
    expect(apiMock.postAdminRemoveItem).not.toHaveBeenCalled();
  });
});
