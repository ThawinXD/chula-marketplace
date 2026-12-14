import type { Quota } from "@chula-marketplace/shared";
import { AlertCircle } from "lucide-react";
import Link from "next/link";
import { buttonClasses } from "@/components/ui/button";

export function LimitReachedCard({ quota }: { quota: Quota }) {
  return (
    <div className="mx-auto flex w-full max-w-[480px] flex-col items-center rounded-[20px] border border-border bg-surface px-6 py-10 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-warning-soft text-warning">
        <AlertCircle className="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 className="mt-4 text-[20px] leading-[30px] font-semibold text-text">
        ลงประกาศครบ {quota.max} รายการแล้ว
      </h1>
      <p className="mt-2 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
        ตอนนี้คุณมีประกาศที่แสดงอยู่ {quota.live} รายการ (สูงสุด {quota.max} รายการพร้อมกัน)
        ปิดประกาศที่ขายแล้วหรือลบประกาศเดิมก่อนจึงจะลงขายเพิ่มได้
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link href="/me/listings" className={buttonClasses({ variant: "primary", size: "lg" })}>
          ไปที่ประกาศของฉัน
        </Link>
        <Link href="/" className={buttonClasses({ variant: "secondary", size: "lg" })}>
          กลับหน้าแรก
        </Link>
      </div>
    </div>
  );
}
