import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, fetchMe, isApiError } from "@/lib/api-client";
import { clearSessionCookies, SESSION_COOKIE_NAME } from "@/lib/cookies";

export interface HeaderMeSummary {
  displayName: string | null;
  avatarUrl: string | null;
  unreadNotifications: number;
}

export async function GET(request: NextRequest): Promise<NextResponse> {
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
    const me = await fetchMe(token, client);
    const summary: HeaderMeSummary = {
      displayName: me.profile.customName ?? me.profile.publicName ?? null,
      avatarUrl: me.profile.avatarUrl,
      unreadNotifications:
        typeof me.unreadNotifications === "number" &&
        Number.isFinite(me.unreadNotifications) &&
        me.unreadNotifications > 0
          ? Math.floor(me.unreadNotifications)
          : 0,
    };
    return NextResponse.json(summary, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (isApiError(error)) {
      const res = NextResponse.json(
        { error: { code: error.code, message: error.message } },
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
