import type { Metadata } from "next";
import { notFound, redirect, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ListingForm } from "@/components/sell/listing-form";
import { Skeleton } from "@/components/ui/skeleton";
import { fetchMyItem, isApiError } from "@/lib/api-client";
import { requireAuth } from "@/lib/auth";
import { getSafeMeta } from "@/lib/cached-data";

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

  // Only LIVE listings may be edited; expired ones must be renewed first
  if (item.phase !== "LIVE") {
    redirect("/me/listings?tab=expired");
  }

  return (
    <ListingForm
      mode="edit"
      userId={me.id}
      meta={meta}
      profile={me.profile}
      initialQuota={me.quota}
      existingItem={item}
    />
  );
}

export default function EditListingPage(props: PageProps<"/items/[id]/edit">) {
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
        <EditListingContent params={props.params} />
      </Suspense>
    </MarketplaceShell>
  );
}
