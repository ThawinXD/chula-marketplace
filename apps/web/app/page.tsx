import { Suspense } from "react";
import { BrowseView } from "@/components/listings/browse-view";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ItemCardSkeleton, Skeleton } from "@/components/ui/skeleton";
import { getSafeLatestBrowse, getSafeMeta } from "@/lib/cached-data";

async function HomeContent() {
  const [meta, { data, renderedAt, unavailable }] = await Promise.all([
    getSafeMeta(),
    getSafeLatestBrowse(),
  ]);

  return (
    <BrowseView
      meta={meta}
      response={data}
      filters={{}}
      heading="ประกาศล่าสุด"
      nowIso={renderedAt}
      apiUnavailable={unavailable}
    />
  );
}

function BrowseGridFallback() {
  return (
    <div className="mx-auto w-full max-w-[1244px] px-4 pt-5 md:px-6 md:pt-7">
      <Skeleton className="mb-4 h-7 w-40" />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <ItemCardSkeleton key={i} />
        ))}
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <MarketplaceShell>
      <Suspense fallback={<BrowseGridFallback />}>
        <HomeContent />
      </Suspense>
    </MarketplaceShell>
  );
}
