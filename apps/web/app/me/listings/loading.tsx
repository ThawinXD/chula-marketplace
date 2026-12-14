import { Skeleton } from "@/components/ui/skeleton";

export default function MyListingsLoading() {
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-5 px-4 pt-5 md:px-6 md:pt-8">
      <div className="flex items-center justify-between">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-9 w-24 rounded-[10px]" />
      </div>
      <div className="flex gap-3 border-b border-border pb-2.5">
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-20" />
        <Skeleton className="h-6 w-20" />
      </div>
      <div className="flex flex-col gap-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <div
            key={i}
            className="flex gap-4 rounded-[16px] border border-border bg-surface p-4"
          >
            <Skeleton className="h-20 w-20 shrink-0 rounded-[12px]" />
            <div className="flex flex-1 flex-col gap-2">
              <Skeleton className="h-5 w-20" />
              <Skeleton className="h-5 w-2/3" />
              <Skeleton className="h-5 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
