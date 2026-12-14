import { NextResponse } from "next/server";
import { fetchHealth } from "@/lib/api-client";

export async function GET(): Promise<NextResponse> {
  try {
    const health = await fetchHealth({ timeoutMs: 3000, retries: 0 });
    const ok = health.db === "ok" && health.storage === "ok";
    return NextResponse.json(
      { status: health.status },
      {
        status: ok ? 200 : 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  } catch {
    return NextResponse.json(
      { status: "down" },
      {
        status: 503,
        headers: { "Cache-Control": "no-store" },
      },
    );
  }
}
