import { AdminItemsQuerySchema, UuidSchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { AdminItemsClient } from "@/components/admin/admin-items-client";
import { fetchAdminItem, fetchAdminItems } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";

export default async function AdminItemsPage(props: PageProps<"/admin/items">) {
  const raw = await props.searchParams;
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

  const { token, client } = await requireAdmin("/admin/items");
  await io();

  const [itemsRes, meta] = await Promise.all([
    fetchAdminItems(token, query, client),
    getSafeMeta(),
  ]);

  const preferredId =
    rawItem && UuidSchema.safeParse(rawItem).success
      ? rawItem
      : itemsRes.items[0]?.id;

  const initialDetail = preferredId
    ? await fetchAdminItem(token, preferredId, client).catch(() => null)
    : null;

  return (
    <AdminItemsClient
      initialItems={itemsRes.items}
      initialDetail={initialDetail}
      initialQuery={{
        q: query.q ?? "",
        phase: query.phase,
        held: query.held,
      }}
      meta={meta}
    />
  );
}
