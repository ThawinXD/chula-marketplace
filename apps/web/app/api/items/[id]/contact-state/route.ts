import { UuidSchema } from "@chula-marketplace/shared";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, fetchContactState, isApiError } from "@/lib/api-client";
import { clearSessionCookies, SESSION_COOKIE_NAME } from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { isSameOriginBrowserRequest } from "@/lib/request-origin";

export async function GET(
  request: NextRequest,
  context: RouteContext<"/api/items/[id]/contact-state">,
): Promise<NextResponse> {
  const env = getServerEnv();
  if (!isSameOriginBrowserRequest(request, env.NEXT_PUBLIC_WEB_BASE_URL)) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Same-origin request required" } },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return NextResponse.json(
      { error: { code: "VALIDATION_FAILED", message: "Invalid item id" } },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    const res = NextResponse.json(
      { error: { code: "UNAUTHENTICATED", message: "Authentication required" } },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
    clearSessionCookies(res.cookies);
    return res;
  }

  const client = extractClientContext(request.headers);
  try {
    const data = await fetchContactState(token, id, client);
    return NextResponse.json(data, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (isApiError(error)) {
      const res = NextResponse.json(
        {
          error: { code: error.code, message: error.message, details: error.details },
          retryAfterSec: error.retryAfterSec,
        },
        { status: error.status, headers: { "Cache-Control": "no-store" } },
      );
      if (error.status === 401) {
        clearSessionCookies(res.cookies);
      }
      return res;
    }
    return NextResponse.json(
      { error: { code: "OFFLINE", message: "Service unavailable" } },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
