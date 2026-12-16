import { LIMITS } from "@chula-marketplace/shared";
import { Check, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { BrandMark } from "@/components/ui/brand-icons";
import { buttonClasses } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "ลบบัญชีแล้ว",
  robots: { index: false, follow: false },
};

export default function AccountDeletedPage() {
  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-14 max-w-[1244px] items-center px-4 md:h-[73px] md:px-6">
          <Link href="/" className="inline-flex items-center gap-2">
            <BrandMark size={30} />
            <span className="text-[20px] leading-[30px] font-semibold text-text">ตลาดหอ</span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[440px] rounded-[24px] border border-border bg-surface p-6 text-center shadow-sm md:p-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
            <Check className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
          </div>

          <h1 className="mt-4 text-[22px] leading-[30px] font-bold text-text">
            ลบบัญชีแล้ว
          </h1>
          <p className="mt-2 text-[14px] leading-[22px] text-text-muted md:text-[15px]">
            เราลบประกาศ ประวัติการขาย รูปภาพ ช่องทางติดต่อ และข้อมูลส่วนตัวของคุณแล้ว
            และออกจากระบบในทุกอุปกรณ์
          </p>

          <div className="mt-5 flex items-start gap-2.5 rounded-[14px] bg-info-soft px-4 py-3 text-left text-[13px] leading-[20px] text-info">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              บันทึกการใช้งานเก็บต่อตาม พ.ร.บ.คอมพิวเตอร์ฯ อย่างน้อย {LIMITS.endedRetentionDays}{" "}
              วันแล้วจึงลบ ข้อมูลสำรองจะหายไปภายใน 30 วัน
            </p>
          </div>

          <div className="mt-6">
            <Link
              href="/"
              className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true })}
            >
              กลับหน้าแรก
            </Link>
          </div>
        </div>
      </main>
    </div>
  );
}
