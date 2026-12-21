"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { MobileBannerSlot } from "./banner-placement";

export interface AppBarProps {
  title: string;
  backHref?: string;
  rightSlot?: ReactNode;
  borderless?: boolean;
}

/**
 * Mobile 56px sub-page header matching the Figma AppBar component.
 */
export function AppBar({ title, backHref, rightSlot, borderless = false }: AppBarProps) {
  const router = useRouter();

  function handleBack() {
    if (backHref) {
      router.push(backHref);
    } else {
      router.back();
    }
  }

  return (
    <>
      <div
        className={[
          "sticky top-0 z-30 bg-surface pt-[env(safe-area-inset-top)] md:hidden",
          borderless ? "" : "border-b border-border",
        ]
          .filter(Boolean)
          .join(" ")}
      >
        <div className="flex h-14 items-center justify-between gap-1 px-2">
          <button
            type="button"
            onClick={handleBack}
            aria-label="ย้อนกลับ"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <ChevronLeft className="h-6 w-6" aria-hidden="true" />
          </button>
          {title ? (
            <h1 className="flex-1 truncate text-left text-[17px] leading-[26px] font-semibold text-text">
              {title}
            </h1>
          ) : (
            <span className="flex-1" aria-hidden="true" />
          )}
          <div className="flex h-10 w-10 shrink-0 items-center justify-end">{rightSlot}</div>
        </div>
      </div>
      <MobileBannerSlot />
    </>
  );
}
