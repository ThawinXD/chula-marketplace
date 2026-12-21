import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME, SIGNED_IN_HINT_COOKIE_NAME } from "@/lib/cookies";

const { updateTagMock, cookieMap, deletedCookies, apiMock } = vi.hoisted(() => ({
  updateTagMock: vi.fn(),
  cookieMap: new Map<string, string>(),
  deletedCookies: [] as string[],
  apiMock: {
    patchMyProfile: vi.fn(),
    putMyAvatar: vi.fn(),
    deleteMyAvatar: vi.fn(),
    isApiError: (err: unknown): err is { status: number; code: string; isOffline: boolean; details?: Record<string, unknown>; retryAfterSec?: number } =>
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

import { removeAvatarAction, setAvatarAction, updateProfileAction } from "./actions";

describe("profile actions", () => {
  beforeEach(() => {
    updateTagMock.mockReset();
    cookieMap.clear();
    deletedCookies.length = 0;
    apiMock.patchMyProfile.mockReset();
    apiMock.putMyAvatar.mockReset();
    apiMock.deleteMyAvatar.mockReset();
  });

  it("revalidates every live item and browse cache after updating profile", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.patchMyProfile.mockResolvedValue({
      profile: {
        publicName: "ณัฐ ส.",
        customName: "พี่นัท",
        avatarUrl: null,
        defaultDormBuildingId: 2,
        defaultContactLinks: null,
        isChulaVerified: true,
      },
      liveItemIds: ["item-a", "item-b"],
    });

    const res = await updateProfileAction({ customName: "พี่นัท" });
    expect(res.ok).toBe(true);
    expect(updateTagMock).toHaveBeenCalledWith("item:item-a");
    expect(updateTagMock).toHaveBeenCalledWith("item:item-b");
    expect(updateTagMock).toHaveBeenCalledWith("browse");
  });

  it("revalidates caches on avatar update and clears cookies on 401", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.putMyAvatar.mockResolvedValue({
      profile: {
        publicName: "ณัฐ ส.",
        customName: null,
        avatarUrl: "http://img.localhost:3902/avatars/u/1",
        defaultDormBuildingId: null,
        defaultContactLinks: null,
        isChulaVerified: true,
      },
      liveItemIds: ["item-1"],
    });

    const okRes = await setAvatarAction("550e8400-e29b-41d4-a716-446655440000");
    expect(okRes.ok).toBe(true);
    expect(updateTagMock).toHaveBeenCalledWith("item:item-1");
    expect(updateTagMock).toHaveBeenCalledWith("browse");

    apiMock.deleteMyAvatar.mockRejectedValue({
      status: 401,
      code: "UNAUTHENTICATED",
      isOffline: false,
    });
    const expiredRes = await removeAvatarAction();
    expect(expiredRes).toEqual({
      ok: false,
      code: "UNAUTHENTICATED",
      fields: undefined,
      retryAfterSec: undefined,
    });
    expect(deletedCookies).toContain(SESSION_COOKIE_NAME);
    expect(deletedCookies).toContain(SIGNED_IN_HINT_COOKIE_NAME);
  });

  it("returns field errors when updateProfileAction fails schema validation", async () => {
    const res = await updateProfileAction({
      defaultDormBuildingId: -1,
    });
    expect(res).toMatchObject({
      ok: false,
      code: "VALIDATION_FAILED",
      fields: expect.objectContaining({ defaultDormBuildingId: expect.any(String) }),
    });
  });
});
