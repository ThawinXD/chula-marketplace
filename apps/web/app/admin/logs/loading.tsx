import { Skeleton } from "@/components/ui/skeleton";

export default function AdminLogsLoading() {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Skeleton className="h-8 w-44" />
        <Skeleton className="h-5 w-96" />
      </div>
      <Skeleton className="h-12 w-full rounded-[12px]" />
      <Skeleton className="h-44 w-full rounded-[16px]" />
      <Skeleton className="h-72 w-full rounded-[16px]" />
    </div>
  );
}
