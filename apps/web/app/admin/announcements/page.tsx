import { AdminAnnouncementsQuerySchema } from "@chula-marketplace/shared";
import { io } from "next/cache";
import { AdminAnnouncementsClient } from "@/components/admin/admin-announcements-client";
import { fetchAdminAnnouncements } from "@/lib/api-client";
import { requireAdmin } from "@/lib/auth";

export default async function AdminAnnouncementsPage(props: PageProps<"/admin/announcements">) {
  const raw = await props.searchParams;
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
