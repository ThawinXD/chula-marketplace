import { AdminUsersQuerySchema, UuidSchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { Suspense } from "react";
import { AdminPageSkeleton } from "@/components/admin/admin-shell";
import { AdminUsersClient } from "@/components/admin/admin-users-client";
import { fetchAdminUser, fetchAdminUsers } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";

export const instant = false;

async function AdminUsersContent({
  searchParams,
}: Pick<PageProps<"/admin/users">, "searchParams">) {
  const raw = await searchParams;
  const rawQ = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const rawStatus = Array.isArray(raw.status) ? raw.status[0] : raw.status;
  const rawUser = Array.isArray(raw.user) ? raw.user[0] : raw.user;

  const parsed = AdminUsersQuerySchema.safeParse({
    q: rawQ || undefined,
    status: rawStatus || undefined,
  });
  const query = parsed.success ? parsed.data : {};

  const { token, client, me } = await requireAdmin("/admin/users");
  await io();

  const usersRes = await fetchAdminUsers(token, query, client);
  const validUserId =
    rawUser && UuidSchema.safeParse(rawUser).success ? rawUser : undefined;
  const preferredId = validUserId ?? usersRes.users[0]?.id;

  const initialDetail = preferredId
    ? await fetchAdminUser(token, preferredId, client).catch(() => null)
    : null;

  return (
    <AdminUsersClient
      currentAdminId={me.id}
      initialUsers={usersRes.users}
      initialDetail={initialDetail}
      initialSelectedId={validUserId ?? null}
      initialQuery={{ q: query.q ?? "", status: query.status }}
      nowIso={new Date().toISOString()}
    />
  );
}

export default function AdminUsersPage(props: PageProps<"/admin/users">) {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <AdminUsersContent searchParams={props.searchParams} />
    </Suspense>
  );
}
