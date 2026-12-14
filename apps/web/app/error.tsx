"use client";

import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import { Button, buttonClasses } from "@/components/ui/button";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <MarketplaceShell showBottomNav={false}>
      <div className="mx-auto flex w-full max-w-[480px] flex-col items-center px-4 py-14 text-center">
        <div className="flex w-full flex-col items-center rounded-[20px] border border-border bg-surface px-6 py-10">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-danger-soft text-danger">
            <AlertTriangle className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="mt-4 text-[20px] leading-[30px] font-semibold text-text">
            เกิดข้อผิดพลาดขึ้นชั่วคราว
          </h1>
          <p className="mt-2 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            ไม่สามารถแสดงหน้านี้ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง
          </p>
          {error.digest ? (
            <p className="mt-3 rounded-[8px] bg-surface-muted px-3 py-1 font-mono text-[12px] text-text-muted md:text-[15px] md:leading-[22px]">
              รหัสอ้างอิง: {error.digest}
            </p>
          ) : null}
          <div className="mt-6 flex items-center gap-3">
            <Button variant="primary" size="lg" onClick={() => reset()}>
              ลองใหม่
            </Button>
            <Link href="/" className={buttonClasses({ variant: "secondary", size: "lg" })}>
              กลับหน้าแรก
            </Link>
          </div>
        </div>
      </div>
    </MarketplaceShell>
  );
}
