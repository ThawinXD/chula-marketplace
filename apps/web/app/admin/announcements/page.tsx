import { AdminAnnouncementsQuerySchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { Suspense } from "react";
import { AdminAnnouncementsClient } from "@/components/admin/admin-announcements-client";
import { AdminPageSkeleton } from "@/components/admin/admin-shell";
import { fetchAdminAnnouncements } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";

export const instant = false;

async function AdminAnnouncementsContent({
  searchParams,
}: Pick<PageProps<"/admin/announcements">, "searchParams">) {
  const raw = await searchParams;
  const rawTab = Array.isArray(raw.tab) ? raw.tab[0] : raw.tab;
  const parsed = AdminAnnouncementsQuerySchema.safeParse({ tab: rawTab });
  const activeTab = parsed.success ? parsed.data.tab : "current";

  const { token, client } = await requireAdmin(`/admin/announcements?tab=${activeTab}`);
  await io();

  const [currentRes, endedRes] = await Promise.all([
    fetchAdminAnnouncements(token, "current", client),
    activeTab === "ended" ? fetchAdminAnnouncements(token, "ended", client) : Promise.resolve(null),
  ]);

  const list =
    activeTab === "current" ? currentRes.announcements : endedRes?.announcements ?? [];

  return (
    <AdminAnnouncementsClient
      activeTab={activeTab}
      announcements={list}
      currentAnnouncements={currentRes.announcements}
      nowIso={new Date().toISOString()}
    />
  );
}

export default function AdminAnnouncementsPage(props: PageProps<"/admin/announcements">) {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <AdminAnnouncementsContent searchParams={props.searchParams} />
    </Suspense>
  );
}
