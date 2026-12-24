import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { AccountShell } from "@/components/account/account-nav";
import { NotificationsClient } from "@/components/account/notifications-client";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import { NotificationsSkeleton } from "./loading";

export const metadata: Metadata = {
  title: "การแจ้งเตือน",
  robots: { index: false, follow: false },
};

async function NotificationsContent() {
  const [{ me }, meta] = await Promise.all([
    requireAuth({ allowPolicyUnacked: true, nextPath: "/me/notifications" }),
    getSafeMeta(),
  ]);
  await io();

  return <NotificationsClient me={me} meta={meta} />;
}

export default function NotificationsPage() {
  return (
    <AccountShell appBarTitle="การแจ้งเตือน" appBarBackHref="/me">
      <Suspense fallback={<NotificationsSkeleton />}>
        <NotificationsContent />
      </Suspense>
    </AccountShell>
  );
}
