import { AccountShell } from "@/components/account/account-nav";
import { Skeleton } from "@/components/ui/skeleton";

export function NotificationsSkeleton() {
  return (
    <div className="flex w-full flex-col gap-4 md:gap-5">
      <Skeleton className="hidden h-9 w-40 md:block" />
      <Skeleton className="h-[45px] -mx-4 -mt-4 rounded-none md:mx-0 md:mt-0 md:h-[43px] md:w-44 md:rounded-md" />
      <Skeleton className="h-64 w-full rounded-[16px]" />
    </div>
  );
}

// The route's instant loading state replaces the whole page, so it carries the page's shell:
// without it the header and bottom nav vanish during navigation. The page's own Suspense uses the
// skeleton alone, inside its shell.
export default function NotificationsLoading() {
  return (
    <AccountShell appBarTitle="การแจ้งเตือน" appBarBackHref="/me" appBarBorderless>
      <NotificationsSkeleton />
    </AccountShell>
  );
}
