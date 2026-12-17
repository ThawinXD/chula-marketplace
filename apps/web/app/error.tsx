"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { MobilePageSearch } from "@/components/layout/mobile-page-search";
import { Button, buttonClasses } from "@/components/ui/button";
import { ERROR_PAGE_TITLE, errorPageBody } from "@/lib/copy/errors";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <MarketplaceShell>
      <MobilePageSearch />

      <div className="mx-auto flex w-full max-w-[1104px] flex-col px-4 pt-4 md:px-0 md:pt-[52px]">
        <div className="mx-auto flex w-full flex-col items-center gap-2.5 py-3 text-center md:max-w-[520px] md:gap-3.5 md:rounded-[16px] md:border md:border-border md:bg-surface md:p-8">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-surface-muted text-text-muted">
            <AlertTriangle className="h-[30px] w-[30px]" aria-hidden="true" />
          </div>
          <h1 className="text-[20px] leading-[30px] font-semibold text-text">{ERROR_PAGE_TITLE}</h1>
          <p className="text-[15px] leading-[24px] text-text-muted [overflow-wrap:anywhere]">
            {errorPageBody(error.digest)}
          </p>

          {/* Mobile: a small "try again" with a text link under it */}
          <Button
            variant="primary"
            size="sm"
            onClick={() => reset()}
            className="md:hidden"
          >
            ลองใหม่
          </Button>
          <Link
            href="/"
            className={buttonClasses({ variant: "ghost", size: "sm", className: "md:hidden" })}
          >
            กลับหน้าแรก
          </Link>

          {/* Desktop: two equal buttons, the main action on the right */}
          <div className="hidden w-full grid-cols-2 gap-2.5 md:grid">
            <Link href="/" className={buttonClasses({ variant: "ghost", size: "lg" })}>
              กลับหน้าแรก
            </Link>
            <Button variant="primary" size="lg" onClick={() => reset()}>
              ลองใหม่
            </Button>
          </div>
        </div>
      </div>
    </MarketplaceShell>
  );
}
