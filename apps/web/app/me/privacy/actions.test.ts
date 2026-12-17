import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME, SIGNED_IN_HINT_COOKIE_NAME } from "@/lib/cookies";

const { updateTagMock, cookieMap, deletedCookies, apiMock } = vi.hoisted(() => ({
  updateTagMock: vi.fn(),
  cookieMap: new Map<string, string>(),
  deletedCookies: [] as string[],
  apiMock: {
    deleteMyAccount: vi.fn(),
    patchEmailPreferences: vi.fn(),
    isApiError: (err: unknown): err is { status: number; code: string; isOffline: boolean; retryAfterSec?: number } =>
      typeof err === "object" && err !== null && "code" in err,
  },
}));

vi.mock("next/cache", () => ({ updateTag: updateTagMock }));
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

import { deleteAccountAction, updateEmailPreferencesAction } from "./actions";

describe("deleteAccountAction", () => {
  beforeEach(() => {
    updateTagMock.mockReset();
    cookieMap.clear();
    deletedCookies.length = 0;
    apiMock.deleteMyAccount.mockReset();
  });

  it("rejects mismatched confirmation text before calling API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    const res = await deleteAccountAction("delete my account");
    expect(res).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(apiMock.deleteMyAccount).not.toHaveBeenCalled();
  });

  it("preserves session cookies when API requires recent re-authentication (403 REAUTH_REQUIRED)", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.deleteMyAccount.mockRejectedValue({
      status: 403,
      code: "REAUTH_REQUIRED",
      isOffline: false,
    });

    const res = await deleteAccountAction("DELETE MY ACCOUNT");
    expect(res).toEqual({ ok: false, code: "REAUTH_REQUIRED", retryAfterSec: undefined });
    expect(deletedCookies).toHaveLength(0);
  });

  it("revalidates browse and every removed item cache and clears both cookies on success", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.deleteMyAccount.mockResolvedValue({
      removedItemIds: ["rem-1", "rem-2"],
    });

    const res = await deleteAccountAction("DELETE MY ACCOUNT");
    expect(res).toEqual({ ok: true });
    expect(updateTagMock).toHaveBeenCalledWith("item:rem-1");
    expect(updateTagMock).toHaveBeenCalledWith("item:rem-2");
    expect(updateTagMock).toHaveBeenCalledWith("browse");
    expect(updateTagMock).toHaveBeenCalledWith("meta");
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);
    expect(deletedCookies).toContain(SIGNED_IN_HINT_COOKIE_NAME);
  });
});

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
    apiMock.patchEmailPreferences.mockRejectedValueOnce({ status: 401, code: "UNAUTHENTICATED", isOffline: false });
    expect(await updateEmailPreferencesAction({ expiryReminders: false })).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
    });
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);

    apiMock.patchEmailPreferences.mockRejectedValueOnce({ status: 503, code: "OFFLINE", isOffline: true });
    expect(await updateEmailPreferencesAction({ expiryReminders: false })).toEqual({
      ok: false,
      code: "OFFLINE",
    });
  });
});
