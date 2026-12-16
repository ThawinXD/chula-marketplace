import { SellerItemsQuerySchema } from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { AccountShell } from "@/components/account/account-nav";
import { MyListingsClient } from "@/components/sell/my-listings-client";
import { fetchMyItems, fetchMySales } from "@/lib/api-client";
import { requireAuth } from "@/lib/auth";
import { splitEnded } from "@/lib/sales-history";
import { MyListingsSkeleton } from "./loading";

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
  const [activeRes, liveCount, expiredCount, endedItems, sales] = await Promise.all([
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
          .then((r) => r.items)
          .catch(() => null),
    // The sales history outlives the listing rows; null if it couldn't be loaded (splitEnded falls back).
    fetchMySales(token, client)
      .then((r) => r.sales)
      .catch(() => null),
  ]);
  const { items, quota } = activeRes;
  const ended = tab === "ended" ? items : endedItems;
  const endedGroups = ended ? splitEnded(ended, sales) : null;
  const tabCounts = {
    live: tab === "live" ? items.length : liveCount ?? undefined,
    expired: tab === "expired" ? items.length : expiredCount ?? undefined,
    ended: endedGroups ? endedGroups.sold.length + endedGroups.closed.length : undefined,
  };
  const nowIso = new Date().toISOString();

  return (
    <MyListingsClient
      activeTab={tab}
      items={items}
      sales={sales}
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
      <Suspense fallback={<MyListingsSkeleton />}>
        <MyListingsContent searchParams={props.searchParams} />
      </Suspense>
    </AccountShell>
  );
}
