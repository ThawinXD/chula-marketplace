import { AccountShell } from "@/components/account/account-nav";
import { Skeleton } from "@/components/ui/skeleton";

export function ProfileSkeleton() {
  return (
    <div className="flex flex-col gap-4 md:gap-5">
      <div className="hidden md:block">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="mt-1 h-5 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:gap-8">
        <div className="flex flex-col gap-4">
          <Skeleton className="h-72 w-full rounded-[16px]" />
          <Skeleton className="h-40 w-full rounded-[16px]" />
          <Skeleton className="h-64 w-full rounded-[16px]" />
        </div>
        <Skeleton className="hidden h-56 w-full rounded-[16px] lg:block" />
      </div>
    </div>
  );
}

// The route's instant loading state replaces the whole page, so it carries the page's shell:
// without it the header and bottom nav vanish during navigation. The page's own Suspense uses the
// skeleton alone, inside its shell.
export default function ProfileLoading() {
  return (
    <AccountShell appBarTitle="แก้ไขโปรไฟล์" appBarBackHref="/me" mobileFlush>
      <ProfileSkeleton />
    </AccountShell>
  );
}
