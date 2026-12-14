"use client";

import Image from "next/image";
import { useState } from "react";
import { initialOfName } from "@/lib/format";

export interface AvatarProps {
  src: string | null | undefined;
  name: string | null | undefined;
  size?: number;
  className?: string;
}

/**
 * Profile avatar rendered without Vercel's image optimizer (unoptimized plain <img>).
 * Falls back to the name's first character when missing or when a cached URL fails to load.
 */
export function Avatar({ src, name, size = 36, className = "" }: AvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const showImage = Boolean(src && src !== failedSrc);
  const initial = initialOfName(name);

  return (
    <span
      className={[
        "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-info-soft text-info font-semibold select-none",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(12, Math.round(size * 0.42)),
      }}
    >
      {showImage && src ? (
        <Image
          src={src}
          alt={name ?? "ผู้ขาย"}
          width={size}
          height={size}
          unoptimized
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initial}</span>
      )}
    </span>
  );
}
