import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME } from "@/lib/cookies";

const { cookieMap, deletedCookies, apiMock } = vi.hoisted(() => ({
  cookieMap: new Map<string, string>(),
  deletedCookies: [] as string[],
  apiMock: {
    patchEmailPreferences: vi.fn(),
    isApiError: (err: unknown): err is { status: number; code: string; isOffline: boolean } =>
      typeof err === "object" && err !== null && "code" in err,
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

import { updateEmailPreferencesAction } from "./actions";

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
