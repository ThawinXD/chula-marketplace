import type { Quota } from "@chula-marketplace/shared";
import { AlertTriangle } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";
import { QuotaCard } from "./quota-card";

export function LimitReachedCard({ quota }: { quota: Quota }) {
  return (
    <div className="mx-auto flex w-full max-w-[520px] flex-col items-center gap-3.5 rounded-[16px] border border-border bg-surface px-5 py-6 text-center md:p-8">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-warning-soft text-warning">
        <AlertTriangle className="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 className="text-[20px] leading-[30px] font-semibold text-text">
        ลงประกาศครบ {quota.max} รายการแล้ว
      </h1>
      <p className="text-[15px] leading-[24px] text-text-muted">
        ปิดประกาศที่ขายแล้ว หรือรอให้ประกาศหมดอายุ แล้วจึงลงใหม่ได้
      </p>
      <QuotaCard quota={quota} layout="stacked" className="w-full text-left" />
      <div className="flex w-full flex-col gap-3.5 md:flex-row-reverse md:gap-2.5">
        <Link
          href="/me/listings"
          className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true, className: "md:flex-1" })}
        >
          ไปที่ประกาศของฉัน
        </Link>
        <Link
          href="/"
          className={buttonClasses({ variant: "ghost", size: "lg", fullWidth: true, className: "md:flex-1" })}
        >
          กลับหน้าแรก
        </Link>
      </div>
    </div>
  );
}
