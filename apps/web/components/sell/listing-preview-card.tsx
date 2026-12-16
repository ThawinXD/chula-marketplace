"use client";

import { ImageIcon, MapPin } from "lucide-react";
import Image from "next/image";
import { ListingImage } from "@/components/ui/listing-image";
import { formatPriceThb } from "@/lib/format";
import { SELL_FORM_COPY } from "@/lib/copy/errors";

/** The cover photo of a listing being written: an uploaded image, a local preview, or none yet. */
export type PreviewPhoto =
  | { kind: "stored"; baseUrl: string }
  | { kind: "local"; url: string }
  | null;

export interface ListingPreviewCardProps {
  title: string;
  /** Null while the price field is empty or not a whole number. */
  priceThb: number | null;
  dormName: string | null;
  timeLabel: string;
  photo: PreviewPhoto;
}

/**
 * How the listing will look as a card on the home page, drawn from the form as the seller types.
 * Same layout as `ItemCard`, but not a link, and the photo can be a local preview (a blob URL),
 * which is shown as is and never goes through an image optimizer.
 */
export function ListingPreviewCard({
  title,
  priceThb,
  dormName,
  timeLabel,
  photo,
}: ListingPreviewCardProps) {
  const trimmedTitle = title.trim();
  const metaParts = [dormName, timeLabel].filter(Boolean);

  return (
    <div
      data-testid="listing-preview-card"
      className="flex min-w-0 flex-col overflow-hidden rounded-[14px] border border-border bg-surface"
    >
      <div className="relative aspect-square w-full overflow-hidden bg-surface-muted md:aspect-auto md:h-[171px]">
        {photo?.kind === "stored" ? (
          <ListingImage
            baseUrl={photo.baseUrl}
            alt={trimmedTitle || SELL_FORM_COPY.previewTitlePlaceholder}
            sizes="300px"
            className="h-full w-full"
          />
        ) : photo?.kind === "local" ? (
          <Image
            src={photo.url}
            alt={trimmedTitle || SELL_FORM_COPY.previewTitlePlaceholder}
            fill
            unoptimized
            className="object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-text-subtle">
            <ImageIcon className="h-7 w-7" aria-hidden="true" />
          </div>
        )}
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1 px-3 py-2.5">
        <p
          className={[
            "line-clamp-2 min-h-[40px] wrap-anywhere text-[14px] leading-[20px] font-medium md:text-[16px] md:leading-[24px]",
            trimmedTitle ? "text-text" : "text-text-subtle",
          ].join(" ")}
        >
          {trimmedTitle || SELL_FORM_COPY.previewTitlePlaceholder}
        </p>
        <p
          className={[
            "text-[16px] leading-[24px] font-bold",
            priceThb === null ? "text-text-subtle" : "text-primary",
          ].join(" ")}
        >
          {priceThb === null ? "฿–" : formatPriceThb(priceThb)}
        </p>
        <p className="flex items-center gap-1 truncate text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
          {dormName ? (
            <MapPin className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
          ) : null}
          <span className="truncate">{metaParts.join(" · ")}</span>
        </p>
      </div>
    </div>
  );
}
