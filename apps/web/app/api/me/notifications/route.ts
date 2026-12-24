import type { NotificationItem } from "@chula-marketplace/shared";
import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, fetchMyNotifications, isApiError } from "@/lib/api-client";
import { clearSessionCookies, SESSION_COOKIE_NAME } from "@/lib/cookies";

export interface HeaderNotifications {
  notifications: NotificationItem[];
  /** The web server's clock, so ages don't depend on the visitor's. */
  nowIso: string;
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
    const data = await fetchMyNotifications(token, client);
    const body: HeaderNotifications = {
      notifications: data.notifications,
      nowIso: new Date().toISOString(),
    };
    return NextResponse.json(body, {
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
