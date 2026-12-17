import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { AccountShell } from "@/components/account/account-nav";
import { SessionsClient } from "@/components/account/sessions-client";
import { fetchMySessions } from "@/lib/api-client";
import { requireAuth } from "@/lib/auth";
import { SessionsSkeleton } from "./loading";

export const metadata: Metadata = {
  title: "อุปกรณ์ที่เข้าสู่ระบบ",
  robots: { index: false, follow: false },
};

async function SessionsContent() {
  const { token, client } = await requireAuth({ nextPath: "/me/sessions" });
  await io();
  const [{ sessions }] = await Promise.all([fetchMySessions(token, client)]);
  const nowIso = new Date().toISOString();

  return <SessionsClient initialSessions={sessions} nowIso={nowIso} />;
}

export default function SessionsPage() {
  return (
    <AccountShell appBarTitle="อุปกรณ์ที่เข้าสู่ระบบ" appBarBackHref="/me" mobileFlush>
      <Suspense fallback={<SessionsSkeleton />}>
        <SessionsContent />
      </Suspense>
    </AccountShell>
  );
}
