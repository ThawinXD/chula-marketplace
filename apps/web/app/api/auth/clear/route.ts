import { NextResponse, type NextRequest } from "next/server";
import { clearSessionCookies } from "@/lib/cookies";
import { sanitizeReturnTo } from "@/lib/format";

export function GET(request: NextRequest): NextResponse {
  const next = sanitizeReturnTo(request.nextUrl.searchParams.get("next"), "/");
  const target = new URL(`/login?error=UNAUTHENTICATED&next=${encodeURIComponent(next)}`, request.url);
  const response = NextResponse.redirect(target);
  clearSessionCookies(response.cookies);
  return response;
}
