import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, postLogout } from "@/lib/api-client";
import { clearSessionCookies, SESSION_COOKIE_NAME } from "@/lib/cookies";
import { getServerEnv } from "@/lib/env";
import { isSameOriginBrowserRequest } from "@/lib/request-origin";

export async function POST(request: NextRequest): Promise<NextResponse> {
  const env = getServerEnv();
  if (
    !isSameOriginBrowserRequest(request, env.NEXT_PUBLIC_WEB_BASE_URL, {
      allowOriginHeaderFallback: true,
    })
  ) {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Same-origin request required" } },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const client = extractClientContext(request.headers);

  if (token) {
    try {
      await postLogout(token, client);
    } catch {
      // Clear local cookies even if the session was already revoked or API is unreachable
    }
  }

  const response = NextResponse.json(
    { ok: true },
    { status: 200, headers: { "Cache-Control": "no-store" } },
  );
  clearSessionCookies(response.cookies);
  return response;
}
