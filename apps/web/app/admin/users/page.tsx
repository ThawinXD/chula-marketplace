import { AdminUsersQuerySchema, UuidSchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { AdminUsersClient } from "@/components/admin/admin-users-client";
import { fetchAdminUser, fetchAdminUsers } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";

export default async function AdminUsersPage(props: PageProps<"/admin/users">) {
  const raw = await props.searchParams;
  const rawQ = Array.isArray(raw.q) ? raw.q[0] : raw.q;
  const rawStatus = Array.isArray(raw.status) ? raw.status[0] : raw.status;
  const rawUser = Array.isArray(raw.user) ? raw.user[0] : raw.user;

  const parsed = AdminUsersQuerySchema.safeParse({
    q: rawQ || undefined,
    status: rawStatus || undefined,
  });
  const query = parsed.success ? parsed.data : {};

  const { token, client } = await requireAdmin("/admin/users");
  await io();

  const usersRes = await fetchAdminUsers(token, query, client);
  const preferredId =
    rawUser && UuidSchema.safeParse(rawUser).success ? rawUser : usersRes.users[0]?.id;

  const initialDetail = preferredId
    ? await fetchAdminUser(token, preferredId, client).catch(() => null)
    : null;

  return (
    <AdminUsersClient
      initialUsers={usersRes.users}
      initialDetail={initialDetail}
      initialQuery={{ q: query.q ?? "", status: query.status }}
      nowIso={new Date().toISOString()}
    />
  );
}
