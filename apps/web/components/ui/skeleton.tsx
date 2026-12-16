export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={["skeleton-shimmer rounded-[10px]", className].filter(Boolean).join(" ")}
    />
  );
}

export function ItemCardSkeleton() {
  return (
    <div className="overflow-hidden rounded-[14px] border border-border bg-surface">
      <Skeleton className="aspect-square w-full rounded-none md:aspect-auto md:h-[171px]" />
      <div className="flex flex-col gap-2 p-3">
        <Skeleton className="h-4 w-5/6" />
        <Skeleton className="h-4 w-2/3" />
        <Skeleton className="h-5 w-1/3" />
        <Skeleton className="h-3.5 w-1/2" />
      </div>
    </div>
  );
}
