import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, fetchMyDataExport, isApiError } from "@/lib/api-client";
import { clearSessionCookies, SESSION_COOKIE_NAME } from "@/lib/cookies";
import { formatIctDateStamp } from "@/lib/format";

export async function GET(request: NextRequest): Promise<NextResponse> {
  // Enforce same-origin navigation/fetch so cross-site top-level or subresource requests cannot trigger data export.
  const secFetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite !== "same-origin") {
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Same-origin request required" } },
      { status: 403, headers: { "Cache-Control": "no-store" } },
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
    const data = await fetchMyDataExport(token, client);
    const filename = `talad-hor-data-${formatIctDateStamp()}.json`;
    return new NextResponse(JSON.stringify(data, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    if (isApiError(error)) {
      const headers = new Headers({ "Cache-Control": "no-store" });
      if (error.retryAfterSec !== undefined) {
        headers.set("Retry-After", String(error.retryAfterSec));
      }
      const res = NextResponse.json(
        {
          error: { code: error.code, message: error.message, details: error.details },
          retryAfterSec: error.retryAfterSec,
        },
        { status: error.status, headers },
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
