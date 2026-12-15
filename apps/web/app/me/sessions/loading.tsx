import { Skeleton } from "@/components/ui/skeleton";

export default function SessionsLoading() {
  return (
    <div className="flex w-full max-w-[680px] flex-col gap-4">
      <div>
        <Skeleton className="hidden h-8 w-52 md:block" />
        <Skeleton className="mt-1 h-5 w-72" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className="h-28 w-full rounded-[16px]" />
        ))}
      </div>
    </div>
  );
}
