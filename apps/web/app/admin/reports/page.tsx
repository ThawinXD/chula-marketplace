import { AdminReportsQuerySchema, UuidSchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { Suspense } from "react";
import { AdminReportsClient } from "@/components/admin/admin-reports-client";
import { AdminPageSkeleton } from "@/components/admin/admin-shell";
import { fetchAdminReports } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";

export const instant = false;

async function AdminReportsContent({
  searchParams,
}: Pick<PageProps<"/admin/reports">, "searchParams">) {
  const raw = await searchParams;
  const rawStatus = Array.isArray(raw.status) ? raw.status[0] : raw.status;
  const rawItem = Array.isArray(raw.item) ? raw.item[0] : raw.item;

  const parsed = AdminReportsQuerySchema.safeParse({ status: rawStatus });
  const activeTab = parsed.success ? parsed.data.status : "OPEN";
  const initialItemId = rawItem && UuidSchema.safeParse(rawItem).success ? rawItem : undefined;

  const { token, client, me } = await requireAdmin(`/admin/reports?status=${activeTab}`);
  await io();

  const [openRes, decidedRes, meta] = await Promise.all([
    fetchAdminReports(token, "OPEN", client),
    activeTab === "DECIDED" ? fetchAdminReports(token, "DECIDED", client) : Promise.resolve(null),
    getSafeMeta(),
  ]);

  return (
    <AdminReportsClient
      currentAdminId={me.id}
      activeTab={activeTab}
      openGroups={openRes.open ?? []}
      decidedReports={decidedRes?.decided ?? []}
      meta={meta}
      initialItemId={initialItemId}
      nowIso={new Date().toISOString()}
    />
  );
}

export default function AdminReportsPage(props: PageProps<"/admin/reports">) {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <AdminReportsContent searchParams={props.searchParams} />
    </Suspense>
  );
}
