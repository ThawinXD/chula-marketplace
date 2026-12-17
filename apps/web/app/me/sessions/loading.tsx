import { AccountShell } from "@/components/account/account-nav";
import { Skeleton } from "@/components/ui/skeleton";

export function SessionsSkeleton() {
  return (
    <div className="flex w-full max-w-[560px] flex-col gap-3 md:max-w-none md:gap-5">
      <div>
        <Skeleton className="hidden h-8 w-52 md:block" />
        <Skeleton className="h-5 w-72 md:mt-1" />
      </div>
      <div className="flex max-w-[560px] flex-col gap-3 md:gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-[14px]" />
        ))}
      </div>
    </div>
  );
}

// The route's instant loading state replaces the whole page, so it carries the page's shell:
// without it the header and bottom nav vanish during navigation. The page's own Suspense uses the
// skeleton alone, inside its shell.
export default function SessionsLoading() {
  return (
    <AccountShell appBarTitle="อุปกรณ์ที่เข้าสู่ระบบ" appBarBackHref="/me" mobileFlush>
      <SessionsSkeleton />
    </AccountShell>
  );
}
