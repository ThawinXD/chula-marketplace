import { AdminItemsQuerySchema, UuidSchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { Suspense } from "react";
import { AdminItemsClient } from "@/components/admin/admin-items-client";
import { AdminPageSkeleton } from "@/components/admin/admin-shell";
import { fetchAdminItem, fetchAdminItems } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";

export const instant = false;

async function AdminItemsContent({
  searchParams,
}: Pick<PageProps<"/admin/items">, "searchParams">) {
  const raw = await searchParams;
  const rawQ = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const rawPhase = Array.isArray(raw.phase) ? raw.phase[0] : raw.phase;
  const rawHeld = Array.isArray(raw.held) ? raw.held[0] : raw.held;
  const rawItem = Array.isArray(raw.item) ? raw.item[0] : raw.item;

  const parsed = AdminItemsQuerySchema.safeParse({
    q: rawQ || undefined,
    phase: rawPhase || undefined,
    held: rawHeld || undefined,
  });
  const query = parsed.success ? parsed.data : {};

  const { token, client, me } = await requireAdmin("/admin/items");
  await io();

  const [itemsRes, meta] = await Promise.all([
    fetchAdminItems(token, query, client),
    getSafeMeta(),
  ]);

  const validItemId =
    rawItem && UuidSchema.safeParse(rawItem).success ? rawItem : undefined;
  const preferredId = validItemId ?? itemsRes.items[0]?.id;

  const initialDetail = preferredId
    ? await fetchAdminItem(token, preferredId, client).catch(() => null)
    : null;

  return (
    <AdminItemsClient
      currentAdminId={me.id}
      initialItems={itemsRes.items}
      initialDetail={initialDetail}
      initialSelectedId={validItemId ?? null}
      initialQuery={{
        q: query.q ?? "",
        phase: query.phase,
        held: query.held,
      }}
      meta={meta}
    />
  );
}

export default function AdminItemsPage(props: PageProps<"/admin/items">) {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <AdminItemsContent searchParams={props.searchParams} />
    </Suspense>
  );
}
