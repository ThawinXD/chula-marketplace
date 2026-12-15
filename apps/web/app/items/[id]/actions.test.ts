import { beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_COOKIE_NAME } from "@/lib/cookies";

const { cookieMap, apiMock } = vi.hoisted(() => ({
  cookieMap: new Map<string, string>(),
  apiMock: {
    postItemReport: vi.fn(),
    isApiError: (err: unknown): err is { status: number; code: string; isOffline: boolean; retryAfterSec?: number } =>
      typeof err === "object" && err !== null && "code" in err,
  },
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    set: vi.fn(),
  }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/auth", () => ({
  getSessionToken: async () => cookieMap.get(SESSION_COOKIE_NAME) ?? null,
  getRequestClientContext: async () => ({ ip: "127.0.0.1", ua: "Vitest", country: "TH" }),
}));
vi.mock("@/lib/api-client", () => apiMock);

import { submitReportAction } from "./actions";

describe("submitReportAction", () => {
  beforeEach(() => {
    cookieMap.clear();
    apiMock.postItemReport.mockReset();
  });

  it("validates details max length without hitting API", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    const res = await submitReportAction("item-1", {
      reason: "SCAM",
      details: "ก".repeat(501),
    });
    expect(res).toEqual({ ok: false, code: "VALIDATION_FAILED" });
    expect(apiMock.postItemReport).not.toHaveBeenCalled();
  });

  it("returns ok without exposing internal report count or auto-hide status", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.postItemReport.mockResolvedValue({ id: "rep-1" });

    const res = await submitReportAction("item-1", { reason: "SCAM", details: "ขอโอนมัดจำ" });
    expect(res).toEqual({ ok: true });
    expect(Object.keys(res)).toEqual(["ok"]);
  });

  it("maps 409 ALREADY_REPORTED and 429 RATE_LIMITED with retryAfterSec", async () => {
    cookieMap.set(SESSION_COOKIE_NAME, "sess-1");
    apiMock.postItemReport.mockRejectedValueOnce({
      status: 409,
      code: "ALREADY_REPORTED",
      isOffline: false,
    });
    expect(await submitReportAction("item-1", { reason: "SPAM" })).toEqual({
      ok: false,
      code: "ALREADY_REPORTED",
      retryAfterSec: undefined,
    });

    apiMock.postItemReport.mockRejectedValueOnce({
      status: 429,
      code: "RATE_LIMITED",
      isOffline: false,
      retryAfterSec: 1800,
    });
    expect(await submitReportAction("item-1", { reason: "SPAM" })).toEqual({
      ok: false,
      code: "RATE_LIMITED",
      retryAfterSec: 1800,
    });
  });
});
