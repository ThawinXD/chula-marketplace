import Link from "next/link";
import { PUBLIC_ENV } from "@/lib/public-env";

export function SiteFooter() {
  return (
    <footer className="mt-auto hidden border-t border-border bg-surface md:block">
      <div className="mx-auto flex h-[71px] w-full max-w-[1292px] items-center justify-between gap-6 px-6 text-[15px] leading-[22px]">
        <p className="text-text-muted">
          © 2569 ตลาดหอ · ซื้อขายกันเองนอกแพลตฟอร์ม เราไม่รับชำระเงิน
        </p>
        <nav aria-label="ลิงก์ข้อกำหนด" className="flex items-center gap-6 text-text">
          <Link href="/legal/terms" className="hover:text-primary transition-colors">
            ข้อกำหนดการใช้งาน
          </Link>
          <Link href="/legal/privacy" className="hover:text-primary transition-colors">
            ประกาศความเป็นส่วนตัว
          </Link>
          <Link href="/legal/terms#takedown" className="hover:text-primary transition-colors">
            แจ้งลบเนื้อหา
          </Link>
          {PUBLIC_ENV.contactEmail ? (
            <a
              href={`mailto:${PUBLIC_ENV.contactEmail}`}
              title={PUBLIC_ENV.contactEmail}
              className="hover:text-primary transition-colors"
            >
              ติดต่อเรา
            </a>
          ) : null}
        </nav>
      </div>
    </footer>
  );
}
