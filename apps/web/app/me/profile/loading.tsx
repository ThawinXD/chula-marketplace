import { Skeleton } from "@/components/ui/skeleton";

export default function ProfileLoading() {
  return (
    <div className="flex flex-col gap-5">
      <div>
        <Skeleton className="hidden h-8 w-44 md:block" />
        <Skeleton className="mt-1 h-5 w-72" />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex flex-col gap-5">
          <Skeleton className="h-72 w-full rounded-[16px]" />
          <Skeleton className="h-40 w-full rounded-[16px]" />
          <Skeleton className="h-64 w-full rounded-[16px]" />
        </div>
        <Skeleton className="hidden h-56 w-full rounded-[16px] lg:block" />
      </div>
    </div>
  );
}
