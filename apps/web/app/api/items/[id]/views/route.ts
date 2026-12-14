import { NextResponse, type NextRequest } from "next/server";
import { extractClientContext, recordItemView } from "@/lib/api-client";

export async function POST(
  request: NextRequest,
  context: RouteContext<"/api/items/[id]/views">,
): Promise<NextResponse> {
  const { id } = await context.params;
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
