import type { NotificationItem } from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { AccountShell } from "@/components/account/account-nav";
import { NotificationList, NotificationListError } from "@/components/account/notification-list";
import { NotificationsClient } from "@/components/account/notifications-client";
import {
  NotificationsTabs,
  parseNotificationsTab,
} from "@/components/account/notifications-tabs";
import { fetchMyNotifications } from "@/lib/api-client";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import { NotificationsSkeleton } from "./loading";

export const metadata: Metadata = {
  title: "การแจ้งเตือน",
  robots: { index: false, follow: false },
};

async function NotificationsContent({
  searchParams,
}: Pick<PageProps<"/me/notifications">, "searchParams">) {
  const raw = await searchParams;
  const tab = parseNotificationsTab(raw.tab);
  const nextPath = tab === "email" ? "/me/notifications?tab=email" : "/me/notifications";

  if (tab === "email") {
    const [{ me }, meta] = await Promise.all([
      requireAuth({ allowPolicyUnacked: true, nextPath }),
      getSafeMeta(),
    ]);
    await io();
    const nowMs = new Date().getTime();

    return (
      <div className="flex w-full flex-col gap-4 md:gap-5">
        <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
          การแจ้งเตือน
        </h1>
        <NotificationsTabs activeTab="email" />
        <NotificationsClient me={me} meta={meta} nowMs={nowMs} />
      </div>
    );
  }

  const { token, client } = await requireAuth({ allowPolicyUnacked: true, nextPath });
  await io();

  let notifications: NotificationItem[] | null = null;
  try {
    const res = await fetchMyNotifications(token, client);
    notifications = res.notifications;
  } catch (error) {
    unstable_rethrow(error);
    notifications = null;
  }
  const nowIso = new Date().toISOString();

  return (
    <div className="flex w-full flex-col gap-4 md:gap-5">
      <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
        การแจ้งเตือน
      </h1>
      <NotificationsTabs activeTab="list" />
      {notifications === null ? (
        <NotificationListError />
      ) : (
        <NotificationList notifications={notifications} nowIso={nowIso} />
      )}
    </div>
  );
}

export default function NotificationsPage(props: PageProps<"/me/notifications">) {
  return (
    <AccountShell appBarTitle="การแจ้งเตือน" appBarBackHref="/me" appBarBorderless>
      <Suspense fallback={<NotificationsSkeleton />}>
        <NotificationsContent searchParams={props.searchParams} />
      </Suspense>
    </AccountShell>
  );
}
