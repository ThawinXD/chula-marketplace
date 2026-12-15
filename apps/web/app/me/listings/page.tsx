import { SellerItemsQuerySchema } from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { AccountShell } from "@/components/account/account-nav";
import { MyListingsClient } from "@/components/sell/my-listings-client";
import { fetchMyItems } from "@/lib/api-client";
import { requireAuth } from "@/lib/auth";
import MyListingsLoading from "./loading";

export const metadata: Metadata = {
  title: "ประกาศของฉัน",
  robots: { index: false, follow: false },
};

async function MyListingsContent({
  searchParams,
}: Pick<PageProps<"/me/listings">, "searchParams">) {
  const raw = await searchParams;
  const rawTab = Array.isArray(raw.tab) ? raw.tab[0] : raw.tab;
  const parsed = SellerItemsQuerySchema.safeParse({ tab: rawTab });
  const tab = parsed.success ? parsed.data.tab : "live";

  const { token, client } = await requireAuth({ nextPath: `/me/listings?tab=${tab}` });
  await io();
  const [activeRes, liveCount, expiredCount, endedCount] = await Promise.all([
    fetchMyItems(token, tab, client),
    tab === "live"
      ? Promise.resolve(null)
      : fetchMyItems(token, "live", client)
          .then((r) => r.items.length)
          .catch(() => null),
    tab === "expired"
      ? Promise.resolve(null)
      : fetchMyItems(token, "expired", client)
          .then((r) => r.items.length)
          .catch(() => null),
    tab === "ended"
      ? Promise.resolve(null)
      : fetchMyItems(token, "ended", client)
          .then((r) => r.items.length)
          .catch(() => null),
  ]);
  const { items, quota } = activeRes;
  const tabCounts = {
    live: tab === "live" ? items.length : liveCount ?? undefined,
    expired: tab === "expired" ? items.length : expiredCount ?? undefined,
    ended: tab === "ended" ? items.length : endedCount ?? undefined,
  };
  const nowIso = new Date().toISOString();

  return (
    <MyListingsClient
      activeTab={tab}
      items={items}
      quota={quota}
      tabCounts={tabCounts}
      nowIso={nowIso}
      embedded
    />
  );
}

export default function MyListingsPage(props: PageProps<"/me/listings">) {
  return (
    <AccountShell hideMobileHeader={false} showBottomNav>
      <Suspense fallback={<MyListingsLoading />}>
        <MyListingsContent searchParams={props.searchParams} />
      </Suspense>
    </AccountShell>
  );
}
