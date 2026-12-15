import { AdminTakedownsQuerySchema, UuidSchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { Suspense } from "react";
import { AdminPageSkeleton } from "@/components/admin/admin-shell";
import { AdminTakedownsClient } from "@/components/admin/admin-takedowns-client";
import { fetchAdminTakedowns } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";

export const instant = false;

async function AdminTakedownsContent({
  searchParams,
}: Pick<PageProps<"/admin/takedowns">, "searchParams">) {
  const raw = await searchParams;
  const rawStatus = Array.isArray(raw.status) ? raw.status[0] : raw.status;
  const rawRecordItem = Array.isArray(raw.recordItem) ? raw.recordItem[0] : raw.recordItem;

  const parsed = AdminTakedownsQuerySchema.safeParse({ status: rawStatus });
  const activeTab = parsed.success ? parsed.data.status : "PENDING";
  const initialRecordItemId =
    rawRecordItem && UuidSchema.safeParse(rawRecordItem).success ? rawRecordItem : undefined;

  const { token, client } = await requireAdmin(`/admin/takedowns?status=${activeTab}`);
  await io();

  const [pendingRes, decidedRes, meta] = await Promise.all([
    fetchAdminTakedowns(token, "PENDING", client),
    activeTab === "DECIDED" ? fetchAdminTakedowns(token, "DECIDED", client) : Promise.resolve(null),
    getSafeMeta(),
  ]);

  const list = activeTab === "PENDING" ? pendingRes.takedowns : decidedRes?.takedowns ?? [];

  return (
    <AdminTakedownsClient
      activeTab={activeTab}
      takedowns={list}
      pendingCount={pendingRes.takedowns.length}
      meta={meta}
      initialRecordItemId={initialRecordItemId}
      nowIso={new Date().toISOString()}
    />
  );
}

export default function AdminTakedownsPage(props: PageProps<"/admin/takedowns">) {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <AdminTakedownsContent searchParams={props.searchParams} />
    </Suspense>
  );
}
