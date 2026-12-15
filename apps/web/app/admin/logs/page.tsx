import { ACCESS_LOG_EVENTS, UuidSchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { AdminLogsClient } from "@/components/admin/admin-logs-client";
import { requireAdmin } from "@/lib/auth";
import { formatIctDateStamp } from "@/lib/format";

const ALLOWED_EVENTS: ReadonlySet<string> = new Set(ACCESS_LOG_EVENTS);

export default async function AdminLogsPage(props: PageProps<"/admin/logs">) {
  const raw = await props.searchParams;
  const rawActor = Array.isArray(raw.actorId) ? raw.actorId[0] : raw.actorId;
  const rawTarget = Array.isArray(raw.targetId) ? raw.targetId[0] : raw.targetId;
  const rawEvent = Array.isArray(raw.eventType) ? raw.eventType[0] : raw.eventType;

  await requireAdmin("/admin/logs");
  await io();

  const now = new Date();
  const sixDaysAgo = new Date(now.getTime() - 6 * 86_400_000);

  return (
    <AdminLogsClient
      initialActorId={rawActor && UuidSchema.safeParse(rawActor).success ? rawActor : ""}
      initialTargetId={rawTarget && UuidSchema.safeParse(rawTarget).success ? rawTarget : ""}
      initialEventType={rawEvent && ALLOWED_EVENTS.has(rawEvent) ? rawEvent : ""}
      defaultFromDate={formatIctDateStamp(sixDaysAgo)}
      defaultToDate={formatIctDateStamp(now)}
    />
  );
}
