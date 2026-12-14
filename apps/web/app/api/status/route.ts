import { NextResponse } from "next/server";
import type { Announcement, HealthStatus } from "@chula-marketplace/shared";
import { fetchCurrentAnnouncement, fetchHealth } from "@/lib/api-client";

export interface SiteStatusPayload {
  status: HealthStatus;
  announcement: Announcement | null;
}

export async function GET(): Promise<NextResponse<SiteStatusPayload>> {
  const timeoutMs = 3000;
  try {
    const [health, announcement] = await Promise.all([
      fetchHealth({ timeoutMs, retries: 0 }),
      fetchCurrentAnnouncement({ timeoutMs, retries: 0 }).catch(() => null),
    ]);

    const status: HealthStatus =
      health.status === "down" || health.db !== "ok" || health.storage !== "ok"
        ? "down"
        : health.status === "degraded" || health.search !== "ok"
          ? "degraded"
          : "ok";

    return NextResponse.json(
      {
        status,
        announcement: status === "down" ? null : announcement,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { status: "down", announcement: null },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, s-maxage=30, stale-while-revalidate=30",
        },
      },
    );
  }
}
