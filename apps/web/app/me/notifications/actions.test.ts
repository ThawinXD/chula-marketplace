import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME } from "@/lib/cookies";

const { cookieMap, deletedCookies, apiMock } = vi.hoisted(() => ({
  cookieMap: new Map<string, string>(),
  deletedCookies: [] as string[],
  apiMock: {
    patchEmailPreferences: vi.fn(),
    postNotificationEmail: vi.fn(),
    postNotificationEmailVerify: vi.fn(),
    deleteNotificationEmail: vi.fn(),
    postMarkNotificationsRead: vi.fn(),
    isApiError: (
      err: unknown,
    ): err is {
      status: number;
      code: string;
      isOffline: boolean;
      details?: Record<string, unknown>;
      retryAfterSec?: number;
    } => typeof err === "object" && err !== null && "code" in err,
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get(name: string) {
      const value = cookieMap.get(name);
      return value !== undefined ? { name, value } : undefined;
    },
    set(name: string, _value: string, opts?: { maxAge?: number }) {
      if (opts?.maxAge === 0) deletedCookies.push(name);
    },
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/auth", () => ({
  getSessionToken: async () => cookieMap.get(SESSION_COOKIE_NAME) ?? null,
  getRequestClientContext: async () => ({ ip: "127.0.0.1", ua: "Vitest", country: "TH" }),
}));
vi.mock("@/lib/api-client", () => apiMock);

import {
  markNotificationsReadAction,
  removeNotificationEmailAction,
  requestNotificationEmailAction,
  updateEmailPreferencesAction,
  verifyNotificationEmailAction,
} from "./actions";

describe("updateEmailPreferencesAction", () => {
  beforeEach(() => {
    cookieMap.clear();
    deletedCookies.length = 0;
    apiMock.patchEmailPreferences.mockReset();
  });

  it("rejects an empty patch without calling the API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    const res = await updateEmailPreferencesAction({});
    expect(res).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(apiMock.patchEmailPreferences).not.toHaveBeenCalled();
  });

  it("sends the patch with the session and returns the saved preferences", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    const saved = { expiryReminders: true, moderationNotices: false };
    apiMock.patchEmailPreferences.mockResolvedValue({ emailPreferences: saved });

    const res = await updateEmailPreferencesAction({ moderationNotices: false });
    expect(res).toEqual({ ok: true, emailPreferences: saved });
    expect(apiMock.patchEmailPreferences).toHaveBeenCalledWith(
      "sess-1",
      { moderationNotices: false },
      { ip: "127.0.0.1", ua: "Vitest", country: "TH" },
    );
  });

  it("clears cookies on 401 and maps offline errors", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.patchEmailPreferences.mockRejectedValueOnce({
      status: 401,
      code: "UNAUTHENTICATED",
      isOffline: false,
    });
    expect(await updateEmailPreferencesAction({ expiryReminders: false })).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);

    apiMock.patchEmailPreferences.mockRejectedValueOnce({
      status: 503,
      code: "OFFLINE",
      isOffline: true,
    });
    expect(await updateEmailPreferencesAction({ expiryReminders: false })).toEqual({
      ok: false,
      code: "OFFLINE",
    });
  });
});

describe("notification email actions", () => {
  const clientCtx = { ip: "127.0.0.1", ua: "Vitest", country: "TH" };

  beforeEach(() => {
    cookieMap.clear();
    deletedCookies.length = 0;
    apiMock.postNotificationEmail.mockReset();
    apiMock.postNotificationEmailVerify.mockReset();
    apiMock.deleteNotificationEmail.mockReset();
  });

  it("requestNotificationEmailAction rejects invalid emails without calling the API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    const res = await requestNotificationEmailAction("not-an-email");
    expect(res).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(apiMock.postNotificationEmail).not.toHaveBeenCalled();
  });

  it("requestNotificationEmailAction trims/lowercases, forwards valid email, and maps 401/429", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    const state = {
      address: null,
      pending: {
        email: "nat.s@gmail.com",
        expiresAt: "2026-12-24T12:10:00.000Z",
        resendAvailableAt: "2026-12-24T12:01:00.000Z",
        sendFailed: false,
      },
    };
    apiMock.postNotificationEmail.mockResolvedValueOnce(state);

    expect(await requestNotificationEmailAction("  Nat.S@Gmail.com ")).toEqual({
      ok: true,
      state,
    });
    expect(apiMock.postNotificationEmail).toHaveBeenCalledWith(
      "sess-1",
      { email: "nat.s@gmail.com" },
      clientCtx,
    );

    apiMock.postNotificationEmail.mockRejectedValueOnce({
      status: 429,
      code: "RATE_LIMITED",
      isOffline: false,
      retryAfterSec: 42,
    });
    expect(await requestNotificationEmailAction("nat.s@gmail.com")).toEqual({
      ok: false,
      code: "RATE_LIMITED",
      retryAfterSec: 42,
    });

    apiMock.postNotificationEmail.mockRejectedValueOnce({
      status: 401,
      code: "UNAUTHENTICATED",
      isOffline: false,
    });
    expect(await requestNotificationEmailAction("nat.s@gmail.com")).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);
  });

  it("verifyNotificationEmailAction rejects non-6-digit codes, forwards valid code, passes attemptsLeft, and clears cookies on 401", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    expect(await verifyNotificationEmailAction("12345")).toEqual({
      ok: false,
      code: "VALIDATION_FAILED",
    });
    expect(apiMock.postNotificationEmailVerify).not.toHaveBeenCalled();

    const state = { address: "nat.s@gmail.com", pending: null };
    apiMock.postNotificationEmailVerify.mockResolvedValueOnce(state);
    expect(await verifyNotificationEmailAction("001234")).toEqual({
      ok: true,
      state,
    });
    expect(apiMock.postNotificationEmailVerify).toHaveBeenCalledWith(
      "sess-1",
      { code: "001234" },
      clientCtx,
    );

    apiMock.postNotificationEmailVerify.mockRejectedValueOnce({
      status: 422,
      code: "EMAIL_CODE_INVALID",
      isOffline: false,
      details: { attemptsLeft: 4 },
    });
    expect(await verifyNotificationEmailAction("123465")).toEqual({
      ok: false,
      code: "EMAIL_CODE_INVALID",
      attemptsLeft: 4,
    });

    apiMock.postNotificationEmailVerify.mockRejectedValueOnce({
      status: 401,
      code: "UNAUTHENTICATED",
      isOffline: false,
    });
    expect(await verifyNotificationEmailAction("123465")).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);
  });

  it("removeNotificationEmailAction deletes custom address and handles 401 and offline", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    const state = { address: null, pending: null };
    apiMock.deleteNotificationEmail.mockResolvedValueOnce(state);

    expect(await removeNotificationEmailAction()).toEqual({ ok: true, state });
    expect(apiMock.deleteNotificationEmail).toHaveBeenCalledWith("sess-1", clientCtx);

    apiMock.deleteNotificationEmail.mockRejectedValueOnce({
      status: 401,
      code: "UNAUTHENTICATED",
      isOffline: false,
    });
    expect(await removeNotificationEmailAction()).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);

    apiMock.deleteNotificationEmail.mockRejectedValueOnce({
      status: 503,
      code: "OFFLINE",
      isOffline: true,
    });
    expect(await removeNotificationEmailAction()).toEqual({
      ok: false,
      code: "OFFLINE",
    });
  });
});

describe("markNotificationsReadAction", () => {
  const validId = "11111111-1111-4111-8111-111111111111";
  const clientCtx = { ip: "127.0.0.1", ua: "Vitest", country: "TH" };

  beforeEach(() => {
    cookieMap.clear();
    deletedCookies.length = 0;
    apiMock.postMarkNotificationsRead.mockReset();
  });

  it("rejects empty or invalid IDs without calling the API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    expect(await markNotificationsReadAction([])).toEqual({ ok: false });
    expect(await markNotificationsReadAction(["not-a-uuid"])).toEqual({ ok: false });
    expect(apiMock.postMarkNotificationsRead).not.toHaveBeenCalled();
  });

  it("sends valid IDs with the session and returns the updated unread count", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.postMarkNotificationsRead.mockResolvedValueOnce({ unread: 2 });

    expect(await markNotificationsReadAction([validId])).toEqual({ ok: true, unread: 2 });
    expect(apiMock.postMarkNotificationsRead).toHaveBeenCalledWith(
      "sess-1",
      { ids: [validId] },
      clientCtx,
    );
  });

  it("clears cookies on 401 and returns { ok: false } on errors", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.postMarkNotificationsRead.mockRejectedValueOnce({
      status: 401,
      code: "UNAUTHENTICATED",
      isOffline: false,
    });
    expect(await markNotificationsReadAction([validId])).toEqual({ ok: false });
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);

    apiMock.postMarkNotificationsRead.mockRejectedValueOnce(new Error("offline"));
    expect(await markNotificationsReadAction([validId])).toEqual({ ok: false });
  });
});
