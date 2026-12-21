/**
 * Helpers for calling Next.js Server Actions from Client Components without
 * leaking unhandled promise rejections when network failures or server skew
 * errors happen.
 */

export interface SafeActionOfflineResult {
  ok: false;
  code: "OFFLINE";
  retryAfterSec?: undefined;
  quota?: undefined;
  fields?: undefined;
  details?: undefined;
  uploadId?: undefined;
}

/**
 * Returns true if an error is a Next.js control-flow sentinel (such as
 * `redirect()` or `notFound()`) that must be rethrown rather than swallowed.
 */
export function isNextControlFlowError(err: unknown): boolean {
  if (!err || typeof err !== "object" || !("digest" in err)) {
    return false;
  }
  const digest = (err as { digest?: unknown }).digest;
  return (
    typeof digest === "string" &&
    (digest.startsWith("NEXT_REDIRECT") || digest.startsWith("NEXT_HTTP_ERROR_FALLBACK"))
  );
}

/**
 * Awaits a Server Action and converts unexpected RPC / network rejections into
 * `{ ok: false, code: "OFFLINE" }` (or a custom fallback), preserving Next.js
 * control-flow sentinels.
 */
export async function runSafeAction<T>(
  action: () => Promise<T>,
): Promise<T | SafeActionOfflineResult>;
export async function runSafeAction<T, F>(
  action: () => Promise<T>,
  fallback: F,
): Promise<T | F>;
export async function runSafeAction<T, F = SafeActionOfflineResult>(
  action: () => Promise<T>,
  fallback?: F,
): Promise<T | F | SafeActionOfflineResult> {
  try {
    return await action();
  } catch (err) {
    if (isNextControlFlowError(err)) {
      throw err;
    }
    if (fallback !== undefined) {
      return fallback;
    }
    return { ok: false, code: "OFFLINE" };
  }
}

/**
 * Attaches a no-op catch handler to fire-and-forget cleanup Server Actions
 * (such as discarding temporary upload slots) so transient failures never
 * surface as unhandled promise rejections.
 */
export function ignoreActionRejection(promise: Promise<unknown>): void {
  void promise.catch(() => undefined);
}
