import { SellerItemsQuerySchema } from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { io } from "next/cache";
import { Suspense } from "react";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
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
  const { items, quota } = await fetchMyItems(token, tab, client);
  const nowIso = new Date().toISOString();

  return <MyListingsClient activeTab={tab} items={items} quota={quota} nowIso={nowIso} />;
}

export default function MyListingsPage(props: PageProps<"/me/listings">) {
  return (
    <MarketplaceShell>
      <Suspense fallback={<MyListingsLoading />}>
        <MyListingsContent searchParams={props.searchParams} />
      </Suspense>
    </MarketplaceShell>
  );
}
