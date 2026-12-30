"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { GUIDE_HREF, GUIDE_TITLE } from "@/content/guide";
import { PUBLIC_ENV } from "@/lib/public-env";

const LINK = "transition-colors hover:text-primary";
const CURRENT_LINK = "font-medium text-primary";

const FOOTER_LINKS = [
  { href: GUIDE_HREF, label: GUIDE_TITLE },
  { href: "/legal/terms", label: "ข้อกำหนดการใช้งาน" },
  { href: "/legal/privacy", label: "ประกาศความเป็นส่วนตัว" },
] as const;

function FooterLinkView({
  href,
  label,
  current,
}: {
  href: string;
  label: string;
  current: boolean;
}) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={current ? CURRENT_LINK : LINK}
    >
      {label}
    </Link>
  );
}

function ActiveFooterLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  return <FooterLinkView href={href} label={label} current={pathname === href} />;
}

export function SiteFooter() {
  return (
    <footer className="mt-auto hidden border-t border-border bg-surface md:block">
      <div className="mx-auto flex min-h-[71px] w-full max-w-[1292px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-6 py-3 text-[15px] leading-[22px]">
        <p className="text-text-muted">
          © 2569 ตลาดหอ · ซื้อขายกันเองนอกแพลตฟอร์ม เราไม่รับชำระเงิน
        </p>
        <nav aria-label="ลิงก์ท้ายหน้า" className="flex items-center gap-6 whitespace-nowrap text-text">
          {FOOTER_LINKS.map((link) => (
            <Suspense
              key={link.href}
              fallback={<FooterLinkView href={link.href} label={link.label} current={false} />}
            >
              <ActiveFooterLink href={link.href} label={link.label} />
            </Suspense>
          ))}
          <Link href="/legal/terms#takedown" className={LINK}>
            แจ้งลบเนื้อหา
          </Link>
          {PUBLIC_ENV.contactEmail ? (
            <a
              href={`mailto:${PUBLIC_ENV.contactEmail}`}
              title={PUBLIC_ENV.contactEmail}
              className={LINK}
            >
              ติดต่อเรา
            </a>
          ) : null}
        </nav>
      </div>
    </footer>
  );
}
