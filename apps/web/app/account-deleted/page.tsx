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
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="border-b border-border bg-surface pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex h-14 max-w-[1292px] items-center pr-4 pl-[52px] md:h-[73px] md:px-6">
          <Link href="/" className="inline-flex items-center gap-2">
            <span className="hidden md:inline-flex">
              <BrandMark size={30} />
            </span>
            <span className="text-[17px] leading-[26px] font-semibold text-text md:text-[20px] md:leading-[30px]">
              ตลาดหอ
            </span>
          </Link>
        </div>
      </header>

      <main className="flex flex-1 justify-center px-4 pt-4 pb-10 md:pt-12">
        <div className="flex h-fit w-full max-w-[440px] flex-col items-center gap-3.5 rounded-[16px] border border-border bg-surface px-5 py-6 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
            <Check className="h-7 w-7" aria-hidden="true" />
          </div>

          <h1 className="text-[20px] leading-[30px] font-semibold text-text">ลบบัญชีแล้ว</h1>
          <p className="text-[15px] leading-[24px] text-text-muted">
            เราลบประกาศ ประวัติการขาย รูปภาพ ช่องทางติดต่อ และข้อมูลส่วนตัวของคุณแล้ว
            และออกจากระบบในทุกอุปกรณ์
          </p>

          <div className="flex w-full items-start gap-2.5 rounded-[12px] bg-info-soft p-3 text-left text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
            <Info className="h-5 w-5 shrink-0 text-info" aria-hidden="true" />
            <p>
              บันทึกการใช้งานเก็บต่อตาม พ.ร.บ.คอมพิวเตอร์ฯ อย่างน้อย {LIMITS.endedRetentionDays}{" "}
              วันแล้วจึงลบ ข้อมูลสำรองจะหายไปภายใน 30 วัน
            </p>
          </div>

          <Link
            href="/"
            className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true })}
          >
            กลับหน้าแรก
          </Link>
        </div>
      </main>
    </div>
  );
}
