import { AccountShell } from "@/components/account/account-nav";
import { Skeleton } from "@/components/ui/skeleton";

export function PrivacySkeleton() {
  return (
    <div className="flex w-full max-w-[560px] flex-col gap-4 md:gap-5">
      <div>
        <Skeleton className="hidden h-8 w-56 md:block" />
        <Skeleton className="h-5 w-72 md:mt-1" />
      </div>
      <Skeleton className="h-44 w-full rounded-[16px]" />
      <Skeleton className="h-36 w-full rounded-[16px]" />
      <Skeleton className="h-40 w-full rounded-[16px]" />
    </div>
  );
}

// The route's instant loading state replaces the whole page, so it carries the page's shell:
// without it the header and bottom nav vanish during navigation. The page's own Suspense uses the
// skeleton alone, inside its shell.
export default function PrivacyLoading() {
  return (
    <AccountShell appBarTitle="ข้อมูลและความเป็นส่วนตัว" appBarBackHref="/me">
      <PrivacySkeleton />
    </AccountShell>
  );
}
