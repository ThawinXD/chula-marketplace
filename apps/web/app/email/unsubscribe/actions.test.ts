import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiMock } = vi.hoisted(() => ({
  apiMock: {
    postEmailUnsubscribe: vi.fn(),
    isApiError: (err: unknown): err is { status: number; code: string; isOffline: boolean } =>
      typeof err === "object" && err !== null && "code" in err,
  },
}));
vi.mock("@/lib/api-client", () => apiMock);
vi.mock("@/lib/auth", () => ({
  getRequestClientContext: async () => ({ ip: "127.0.0.1", ua: "Vitest", country: "TH" }),
}));

import { unsubscribeAction } from "./actions";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TOKEN = "abcdefghijklmnopqrstuvwxyz012345";

function form(fields: Record<string, string>): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.set(k, v);
  return fd;
}

describe("unsubscribeAction", () => {
  beforeEach(() => apiMock.postEmailUnsubscribe.mockReset());

  it("returns invalid for bad parameters without calling the API", async () => {
    expect(await unsubscribeAction({ status: "idle" }, form({ u: USER_ID, c: "expiry" }))).toEqual({
      status: "invalid",
    });
    expect(apiMock.postEmailUnsubscribe).not.toHaveBeenCalled();
  });

  it("unsubscribes with the link's parameters", async () => {
    apiMock.postEmailUnsubscribe.mockResolvedValue(undefined);
    const res = await unsubscribeAction({ status: "idle" }, form({ u: USER_ID, c: "moderation", t: TOKEN }));
    expect(res).toEqual({ status: "done" });
    expect(apiMock.postEmailUnsubscribe).toHaveBeenCalledWith(
      { userId: USER_ID, category: "moderation", token: TOKEN },
      { ip: "127.0.0.1", ua: "Vitest", country: "TH" },
    );
  });

  it("maps 403 to forbidden and offline to the site's offline message", async () => {
    apiMock.postEmailUnsubscribe.mockRejectedValueOnce({ status: 403, code: "FORBIDDEN", isOffline: false });
    expect(await unsubscribeAction({ status: "idle" }, form({ u: USER_ID, c: "expiry", t: TOKEN }))).toEqual({
      status: "forbidden",
    });

    apiMock.postEmailUnsubscribe.mockRejectedValueOnce({ status: 503, code: "OFFLINE", isOffline: true });
    expect(await unsubscribeAction({ status: "idle" }, form({ u: USER_ID, c: "expiry", t: TOKEN }))).toEqual({
      status: "error",
      message: "ระบบปิดปรับปรุงชั่วคราว ทำรายการไม่ได้ในขณะนี้",
    });
  });
});
