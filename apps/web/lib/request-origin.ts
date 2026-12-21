import "server-only";
import type { NextRequest } from "next/server";

/**
 * Verifies that a browser request originated from this app's origin.
 * Rejects any cross-site, same-site, or top-level navigation Sec-Fetch-Site values.
 */
export function isSameOriginBrowserRequest(
  request: NextRequest,
  webBaseUrl: string,
  options?: { allowOriginHeaderFallback?: boolean },
): boolean {
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite) {
    return secFetchSite === "same-origin";
  }

  if (options?.allowOriginHeaderFallback) {
    const origin = request.headers.get("origin")?.trim();
    if (!origin) return false;
    try {
      return origin === new URL(webBaseUrl).origin;
    } catch {
      return false;
    }
  }

  return false;
}
