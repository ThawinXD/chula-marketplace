import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { ItemCardSkeleton, Skeleton } from "@/components/ui/skeleton";

export function BrowseSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-[1292px] gap-8 px-4 pt-5 md:px-6 md:pt-7">
      <div className="hidden w-[260px] shrink-0 flex-col gap-4 md:flex">
        <Skeleton className="h-5 w-24" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-5/6" />
        <Skeleton className="h-9 w-4/5" />
        <Skeleton className="h-9 w-3/4" />
      </div>
      <div className="flex-1">
        <div className="mb-4 flex items-center justify-between gap-3">
          <Skeleton className="h-7 w-44" />
          <Skeleton className="h-9 w-28 rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 md:gap-6">
          {Array.from({ length: 8 }).map((_, i) => (
            <ItemCardSkeleton key={i} />
          ))}
        </div>
      </div>
    </div>
  );
}

// The route's instant loading state replaces the whole page, so it carries the page's shell:
// without it the header and bottom nav vanish during navigation. The page's own Suspense uses the
// skeleton alone, inside its shell.
export default function BrowseLoading() {
  return (
    <MarketplaceShell>
      <BrowseSkeleton />
    </MarketplaceShell>
  );
}
