import { AccountShell } from "@/components/account/account-nav";
import { Skeleton } from "@/components/ui/skeleton";

export function NotificationsSkeleton() {
  return (
    <div className="flex w-full max-w-[560px] flex-col gap-3 md:gap-5">
      <div>
        <Skeleton className="hidden h-9 w-40 md:block" />
        <Skeleton className="h-5 w-64 md:mt-1" />
      </div>
      <Skeleton className="h-56 w-full rounded-[16px]" />
    </div>
  );
}

// The route's instant loading state replaces the whole page, so it carries the page's shell:
// without it the header and bottom nav vanish during navigation. The page's own Suspense uses the
// skeleton alone, inside its shell.
export default function NotificationsLoading() {
  return (
    <AccountShell appBarTitle="การแจ้งเตือน" appBarBackHref="/me">
      <NotificationsSkeleton />
    </AccountShell>
  );
}
