import { LIMITS } from "@chula-marketplace/shared";
import { Clock, Image as ImageIcon, Lock, ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/ui/brand-icons";

/**
 * Pink brand panel on the left of the desktop auth screens (login, sign-up and
 * welcome). Hidden below the lg breakpoint, where each screen shows its own hero.
 */
export function DesktopBrandPanel() {
  return (
    <aside
      aria-label="เกี่ยวกับตลาดหอ"
      className="hidden bg-primary-soft px-10 py-8 lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-[44.444%] lg:min-w-[380px] lg:max-w-[640px] lg:shrink-0 lg:flex-col lg:justify-center xl:px-20"
    >
      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-4 xl:gap-5">
        <BrandMark size={72} />

        <div className="flex flex-col gap-2.5">
          <p className="text-[26px] leading-[36px] font-bold text-text">ตลาดหอ</p>
          <p className="text-[17px] leading-[26px] font-semibold text-text-muted">
            ซื้อขายของมือสองกับเพื่อนในหอจุฬาฯ ง่าย ปลอดภัย ไม่มีค่าธรรมเนียม
          </p>
        </div>

        <ul className="flex flex-col gap-3 pt-1 text-[15px] leading-[24px] text-text-muted">
          <li className="flex items-start gap-2.5">
            <ShieldCheck className="mt-[3px] h-[18px] w-[18px] shrink-0 text-primary" aria-hidden="true" />
            <span>นัดดูของจริงที่หอ ไม่ต้องโอนเงินก่อน</span>
          </li>
          <li className="flex items-start gap-2.5">
            <Lock className="mt-[3px] h-[18px] w-[18px] shrink-0 text-primary" aria-hidden="true" />
            <span>ช่องทางติดต่อเห็นเฉพาะผู้ที่เข้าสู่ระบบ</span>
          </li>
          <li className="flex items-start gap-2.5">
            <Clock className="mt-[3px] h-[18px] w-[18px] shrink-0 text-primary" aria-hidden="true" />
            <span>{`ประกาศแสดง ${LIMITS.listingDays} วัน รูปภาพถูกลบเมื่อขายแล้ว`}</span>
          </li>
        </ul>

        <div className="flex gap-3 pt-3" aria-hidden="true">
          {(["bg-info-soft", "bg-surface", "bg-warning-soft"] as const).map((tileBg) => (
            <div
              key={tileBg}
              className={`flex h-[104px] w-[104px] items-center justify-center rounded-[16px] text-text-muted xl:h-[120px] xl:w-[120px] ${tileBg}`}
            >
              <ImageIcon className="h-7 w-7 stroke-[1.75]" />
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
}
