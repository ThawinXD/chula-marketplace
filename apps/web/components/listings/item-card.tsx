import type { ItemCard as ItemCardData, Lookup } from "@chula-marketplace/shared";
import { BadgeCheck, MapPin } from "lucide-react";
import Link from "next/link";
import { ListingImage } from "@/components/ui/listing-image";
import { formatPriceThb, formatRelativeThaiTime, formatThaiShortDate } from "@/lib/format";

export interface ItemCardProps {
  item: ItemCardData;
  dorm?: Lookup | null;
  nowIso?: string | null;
  priority?: boolean;
  className?: string;
}

export function ItemCard({
  item,
  dorm,
  nowIso,
  priority = false,
  className = "",
}: ItemCardProps) {
  const timeLabel = nowIso
    ? formatRelativeThaiTime(item.publishedAt, new Date(nowIso))
    : formatThaiShortDate(item.publishedAt);
  const metaParts = [dorm?.nameTh, timeLabel].filter(Boolean);

  return (
    <Link
      href={`/items/${item.id}`}
      className={[
        "group flex flex-col overflow-hidden rounded-[14px] border border-border bg-surface transition-shadow hover:shadow-md",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <div className="relative aspect-square w-full overflow-hidden bg-surface-muted">
        <ListingImage
          baseUrl={item.coverImageBaseUrl}
          alt={item.title}
          sizes="(max-width: 767px) 50vw, (max-width: 1279px) 25vw, 240px"
          priority={priority}
          className="h-full w-full transition-transform duration-200 group-hover:scale-[1.02]"
        />
        {item.sellerVerified ? (
          <span
            title="นิสิตจุฬาฯ ยืนยันแล้ว"
            className="absolute right-2 top-2 inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface/95 text-primary shadow-sm"
          >
            <BadgeCheck className="h-4 w-4" aria-hidden="true" />
            <span className="sr-only">นิสิตจุฬาฯ ยืนยันแล้ว</span>
          </span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col justify-between gap-1 px-3 py-2.5">
        <h3 className="line-clamp-2 min-h-[40px] text-[14px] leading-[20px] font-medium text-text group-hover:text-primary transition-colors md:min-h-[48px] md:text-[16px] md:leading-[24px]">
          {item.title}
        </h3>
        <div className="mt-0.5 flex flex-col gap-1">
          <p className="text-[16px] leading-[24px] font-bold text-primary">
            {formatPriceThb(item.priceThb)}
          </p>
          <p className="flex items-center gap-1 truncate text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            {dorm ? <MapPin className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" /> : null}
            <span className="truncate">{metaParts.join(" · ")}</span>
          </p>
        </div>
      </div>
    </Link>
  );
}
