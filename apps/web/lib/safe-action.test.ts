import { describe, expect, it, vi } from "vitest";
import { ignoreActionRejection, isNextControlFlowError, runSafeAction } from "./safe-action";

describe("safe-action utilities", () => {
  it("converts unexpected RPC rejections into OFFLINE fallback without rejecting", async () => {
    const result = await runSafeAction(async () => {
      throw new Error("Server Action hash mismatch");
    });
    expect(result).toEqual({ ok: false, code: "OFFLINE" });

    const customFallback = await runSafeAction(
      async () => {
        throw new Error("network down");
      },
      { ok: false as const, error: "custom" },
    );
    expect(customFallback).toEqual({ ok: false, error: "custom" });
  });

  it("rethrows Next.js redirect / notFound control-flow sentinels", async () => {
    const redirectErr = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/welcome;307;",
    });
    expect(isNextControlFlowError(redirectErr)).toBe(true);
    await expect(
      runSafeAction(async () => {
        throw redirectErr;
      }),
    ).rejects.toBe(redirectErr);

    const notFoundErr = Object.assign(new Error("NEXT_HTTP_ERROR_FALLBACK"), {
      digest: "NEXT_HTTP_ERROR_FALLBACK;404",
    });
    expect(isNextControlFlowError(notFoundErr)).toBe(true);
  });

  it("swallows rejections passed to ignoreActionRejection", async () => {
    const warnSpy = vi.fn();
    ignoreActionRejection(
      Promise.reject(new Error("discard failed")).catch((e) => {
        warnSpy(e);
        throw e;
      }),
    );
    await Promise.resolve();
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });
});
