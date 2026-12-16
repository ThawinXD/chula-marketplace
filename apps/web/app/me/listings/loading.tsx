import { AccountShell } from "@/components/account/account-nav";
import { MyListingsHeader, MyListingsTabs } from "@/components/sell/my-listings-client";
import { Skeleton } from "@/components/ui/skeleton";

// The real title, button and tabs, with no counts: the numbers in the tabs and the quota only
// appear once the data has loaded.
export function MyListingsSkeleton() {
  return (
    <div className="flex w-full max-w-[820px] flex-col gap-3 md:gap-5" aria-busy="true">
      <MyListingsHeader />
      <MyListingsTabs activeTab="live" />
      <div className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface px-4 py-3.5 md:-order-1 md:rounded-[16px] md:px-5 md:py-4">
        <Skeleton className="h-4 w-[180px] rounded-[6px]" />
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-3 w-[140px] rounded-[6px]" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="flex flex-col gap-4 rounded-[14px] border border-border bg-surface p-3"
          >
            <div className="flex gap-3">
              <Skeleton className="h-[72px] w-[72px] shrink-0 rounded-[10px]" />
              <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                <Skeleton className="h-3.5 w-full max-w-[200px] rounded-[6px]" />
                <Skeleton className="h-4 w-[90px] rounded-[6px]" />
                <Skeleton className="h-3 w-[150px] rounded-[6px]" />
              </div>
            </div>
            <div className="flex gap-2">
              <Skeleton className="h-8 w-24 rounded-full" />
              <Skeleton className="h-8 w-24 rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// The route's instant loading state replaces the whole page, so it carries the page's shell:
// without it the header and bottom nav vanish during navigation. The page's own Suspense uses the
// skeleton alone, inside its shell.
export default function MyListingsLoading() {
  return (
    <AccountShell hideMobileHeader={false} showBottomNav>
      <MyListingsSkeleton />
    </AccountShell>
  );
}
