"use client";

import type { ImageLoaderProps } from "next/image";

/**
 * Picks the pre-generated CDN WebP variant (-thumb or -full) for listing images.
 * Listing photos never pass through Vercel's image optimizer so storage purges
 * remove every served copy. Static local paths and already-suffixed URLs pass through.
 */
export default function cdnLoader({ src, width }: ImageLoaderProps): string {
  if (
    src.startsWith("/") ||
    /\.(webp|png|jpe?g|svg|gif)(\?.*)?$/i.test(src)
  ) {
    return src;
  }
  return `${src}-${width <= 400 ? "thumb" : "full"}.webp`;
}
