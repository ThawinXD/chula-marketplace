import { Skeleton } from "@/components/ui/skeleton";

export default function PrivacyLoading() {
  return (
    <div className="flex w-full max-w-[680px] flex-col gap-5">
      <div>
        <Skeleton className="hidden h-8 w-56 md:block" />
        <Skeleton className="mt-1 h-5 w-72" />
      </div>
      <Skeleton className="h-44 w-full rounded-[16px]" />
      <Skeleton className="h-36 w-full rounded-[16px]" />
      <Skeleton className="h-40 w-full rounded-[16px]" />
    </div>
  );
}
