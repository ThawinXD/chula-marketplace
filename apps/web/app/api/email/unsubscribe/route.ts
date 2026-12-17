import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, isApiError, postEmailUnsubscribe } from "@/lib/api-client";
import { parseUnsubscribeParams, UNSUBSCRIBE_PAGE_PATH } from "@/lib/email-unsubscribe";

const NO_STORE = { "Cache-Control": "no-store" } as const;

function plain(status: number): NextResponse {
  return new NextResponse(null, { status, headers: NO_STORE });
}

/**
 * One-click unsubscribe (RFC 8058), the target of the List-Unsubscribe header. Mail providers POST
 * here with the form body `List-Unsubscribe=One-Click` and the parameters in the URL, so there is
 * no session and no same-origin check: the signed token, checked by the API, is the authorization.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  let params = request.nextUrl.searchParams;
  if (!params.has("u")) {
    // Some clients put the parameters in the form body instead of the URL.
    const type = request.headers.get("content-type") ?? "";
    if (type.includes("application/x-www-form-urlencoded")) {
      params = new URLSearchParams(await request.text().catch(() => ""));
    }
  }

  const req = parseUnsubscribeParams(params);
  if (!req) return plain(400);

  try {
    await postEmailUnsubscribe(req, extractClientContext(request.headers));
    return plain(200);
  } catch (error) {
    if (isApiError(error)) {
      if (error.status === 403 || error.status === 400) return plain(error.status);
      if (error.status === 429) return plain(429);
    }
    return plain(503);
  }
}

/** Opening the URL in a browser shows the confirmation page; a GET never unsubscribes. */
export function GET(request: NextRequest): NextResponse {
  const target = request.nextUrl.clone();
  target.pathname = UNSUBSCRIBE_PAGE_PATH;
  return NextResponse.redirect(target, { status: 303, headers: NO_STORE });
}
