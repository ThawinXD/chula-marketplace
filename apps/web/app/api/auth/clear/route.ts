import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, fetchMe, isApiError } from "@/lib/api-client";
import { clearSessionCookies, SESSION_COOKIE_NAME } from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { sanitizeReturnTo } from "@/lib/format";

export async function GET(request: NextRequest): Promise<NextResponse> {
  const env = getServerEnv();
  const baseUrl = env.NEXT_PUBLIC_WEB_BASE_URL;
  const next = sanitizeReturnTo(request.nextUrl.searchParams.get("next"), "/");
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (token) {
    const client = extractClientContext(request.headers);
    try {
      await fetchMe(token, client);
      // Session is actually valid; do not allow cross-site navigation to clear it.
      const res = NextResponse.redirect(new URL(next, baseUrl));
      res.headers.set("Cache-Control", "no-store");
      return res;
    } catch (error) {
      if (!isApiError(error) || error.status !== 401) {
        const res = NextResponse.redirect(
          new URL(`/login?error=OFFLINE&next=${encodeURIComponent(next)}`, baseUrl),
        );
        res.headers.set("Cache-Control", "no-store");
        return res;
      }
    }
  }

  const target = new URL(
    `/login?error=UNAUTHENTICATED&next=${encodeURIComponent(next)}`,
    baseUrl,
  );
  const response = NextResponse.redirect(target);
  response.headers.set("Cache-Control", "no-store");
  clearSessionCookies(response.cookies);
  return response;
}
