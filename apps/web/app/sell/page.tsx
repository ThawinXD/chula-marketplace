import type { Metadata } from "next";
import { Suspense } from "react";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ListingForm } from "@/components/sell/listing-form";
import { Skeleton } from "@/components/ui/skeleton";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";

export const metadata: Metadata = {
  title: "ลงขายสินค้า",
  robots: { index: false, follow: false },
};

async function SellPageContent() {
  const [{ me }, meta] = await Promise.all([
    requireAuth({ nextPath: "/sell" }),
    getSafeMeta(),
  ]);

  return (
    <ListingForm
      mode="create"
      userId={me.id}
      meta={meta}
      profile={me.profile}
      initialQuota={me.quota}
    />
  );
}

export default function SellPage() {
  return (
    <MarketplaceShell hideMobileHeader showBottomNav={false}>
      <Suspense
        fallback={
          <div className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-4 pt-6 md:px-6">
            <Skeleton className="h-9 w-40" />
            <Skeleton className="h-44 w-full rounded-[16px]" />
            <Skeleton className="h-72 w-full rounded-[16px]" />
          </div>
        }
      >
        <SellPageContent />
      </Suspense>
    </MarketplaceShell>
  );
}
