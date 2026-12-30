import type { Metadata } from "next";
import { Suspense } from "react";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { CreateListingForm } from "@/components/sell/create-listing-form";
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
    <CreateListingForm
      userId={me.id}
      meta={meta}
      profile={me.profile}
      initialQuota={me.quota}
      expiryEmailOn={me.emailPreferences.expiryReminders}
      nowIso={new Date().toISOString()}
    />
  );
}

export default function SellPage() {
  return (
    <MarketplaceShell hideMobileHeader showBottomNav={false}>
      <Suspense
        fallback={
          <div className="mx-auto w-full max-w-[1152px] px-4 pt-4 md:px-6 md:pt-7">
            <Skeleton className="mb-6 hidden h-[62px] w-72 md:block" />
            <div className="md:grid md:grid-cols-[minmax(0,1fr)_340px] md:gap-8">
              <div className="flex flex-col gap-5">
                <Skeleton className="h-16 w-full rounded-[12px] md:hidden" />
                <Skeleton className="h-40 w-full rounded-[16px] md:h-[314px]" />
                <Skeleton className="h-72 w-full rounded-[16px]" />
              </div>
              <Skeleton className="hidden h-[391px] w-full rounded-[16px] md:block" />
            </div>
          </div>
        }
      >
        <SellPageContent />
      </Suspense>
    </MarketplaceShell>
  );
}
