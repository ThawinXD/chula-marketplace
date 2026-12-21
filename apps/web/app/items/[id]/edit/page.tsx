import { UuidSchema } from "@chula-marketplace/shared";
import type { Metadata } from "next";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ListingForm } from "@/components/sell/listing-form";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMyItem, isApiError } from "@/lib/api-client";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";
import { myListingsHrefForPhase } from "@/lib/seller-tab";

export const metadata: Metadata = {
  title: "แก้ไขประกาศ",
  robots: { index: false, follow: false },
};

async function EditListingContent({
  params,
}: Pick<PageProps<"/items/[id]/edit">, "params">) {
  const { id } = await params;
  const [{ token, me, client }, meta] = await Promise.all([
    requireAuth({ nextPath: `/items/${id}/edit` }),
    getSafeMeta(),
  ]);

  if (!UuidSchema.safeParse(id).success) {
    notFound();
  }

  let item;
  try {
    item = await fetchMyItem(token, id, client);
  } catch (error) {
    unstable_rethrow(error);
    if (isApiError(error) && (error.status === 404 || error.status === 400 || error.status === 403)) {
      notFound();
    }
    throw error;
  }

  // Only LIVE listings may be edited; send each non-live phase to its matching listings tab.
  if (item.phase !== "LIVE") {
    redirect(myListingsHrefForPhase(item.phase));
  }

  return (
    <ListingForm
      mode="edit"
      userId={me.id}
      meta={meta}
      profile={me.profile}
      initialQuota={me.quota}
      existingItem={item}
      nowIso={new Date().toISOString()}
    />
  );
}

export default function EditListingPage(props: PageProps<"/items/[id]/edit">) {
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
        <EditListingContent params={props.params} />
      </Suspense>
    </MarketplaceShell>
  );
}
