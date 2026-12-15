import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { AccountHub } from "@/components/account/account-hub";
import { AccountShell } from "@/components/account/account-nav";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMySessions } from "@/lib/api-client";
import { requireAuth } from "@/lib/auth";

export const metadata: Metadata = {
  title: "บัญชีของฉัน",
  robots: { index: false, follow: false },
};

async function AccountContent() {
  const { token, client, me } = await requireAuth({ nextPath: "/me" });
  await io();
  const sessionsData = await fetchMySessions(token, client).catch(() => null);
  const sessionCount = sessionsData ? sessionsData.sessions.length : null;

  return <AccountHub me={me} sessionCount={sessionCount} />;
}

export default function MePage() {
  return (
    <AccountShell mobileTopTitle="บัญชีของฉัน" showBottomNav>
      <Suspense
        fallback={
          <div className="flex flex-col gap-4">
            <Skeleton className="h-28 w-full rounded-[16px]" />
            <Skeleton className="h-28 w-full rounded-[16px]" />
            <Skeleton className="h-36 w-full rounded-[16px]" />
          </div>
        }
      >
        <AccountContent />
      </Suspense>
    </AccountShell>
  );
}
