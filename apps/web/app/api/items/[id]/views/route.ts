import { UuidSchema } from "@chula-marketplace/shared";
import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, recordItemView } from "@/lib/api-client";
import { getServerEnv } from "@/lib/env";
import { isSameOriginBrowserRequest } from "@/lib/request-origin";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/items/[id]/views">,
): Promise<NextResponse> {
  const env = getServerEnv();
  if (
    !isSameOriginBrowserRequest(request, env.NEXT_PUBLIC_WEB_BASE_URL, {
      allowOriginHeaderFallback: true,
    })
  ) {
    return new NextResponse(null, {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const { id } = await context.params;
  if (!UuidSchema.safeParse(id).success) {
    return new NextResponse(null, {
      status: 400,
      headers: { "Cache-Control": "no-store" },
    });
  }

  const client = extractClientContext(request.headers);
  try {
    await recordItemView(id, client);
  } catch {
    // View counts are best-effort; never surface errors to the visitor
  }
  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" },
  });
}
