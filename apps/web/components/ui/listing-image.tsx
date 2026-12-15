"use client";

import { ImageIcon } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

export interface ListingImageProps {
  baseUrl: string | null | undefined;
  alt: string;
  sizes: string;
  priority?: boolean;
  className?: string;
}

/**
 * Renders a listing photo through the custom CDN loader (picking -thumb.webp or -full.webp).
 * Falls back to a neutral muted placeholder tile if the image is missing or fails to load.
 */
export function ListingImage({
  baseUrl,
  alt,
  sizes,
  priority = false,
  className = "",
}: ListingImageProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(baseUrl && baseUrl !== failedSrc);

  return (
    <div
      className={[
        "relative overflow-hidden bg-surface-muted flex items-center justify-center",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {showImage && baseUrl ? (
        <Image
          src={baseUrl}
          alt={alt}
          fill
          sizes={sizes}
          preload={priority}
          loading={priority ? "eager" : undefined}
          onError={() => setFailedSrc(baseUrl)}
          className="object-cover"
        />
      ) : (
        <ImageIcon className="h-7 w-7 text-text-subtle" aria-hidden="true" />
      )}
    </div>
  );
}
