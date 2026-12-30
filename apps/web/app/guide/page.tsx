import { ChevronDown, ChevronRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { GUIDE_ICONS, GuideSteps } from "@/components/guide/guide-steps";
import { AppBar } from "@/components/layout/app-bar";
import { MarketplaceShell } from "@/components/layout/marketplace-shell";
import {
  BUY_STEPS,
  BUY_TITLE,
  FAQ,
  FAQ_TITLE,
  GUIDE_TITLE,
  SELL_STEPS,
  SELL_TITLE,
  SETTINGS,
  SETTINGS_TITLE,
} from "@/content/guide";

export const metadata: Metadata = {
  title: GUIDE_TITLE,
  description: "วิธีซื้อ ขาย และตั้งค่าบัญชีในตลาดหอ",
};

const CARD = "rounded-[16px] border border-border bg-surface";
const CARD_TITLE = "text-[17px] leading-[26px] font-semibold text-text";

export default function GuidePage() {
  return (
    <MarketplaceShell hideMobileHeader showBottomNav={false}>
      <AppBar title={GUIDE_TITLE} backHref="/" />

      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-4 px-4 pt-4 md:gap-6 md:px-6 md:pt-7">
        <nav
          aria-label="ตำแหน่งหน้า"
          className="hidden items-center gap-1.5 text-[15px] leading-[22px] md:flex"
        >
          <Link href="/" className="text-text-muted transition-colors hover:text-primary">
            หน้าแรก
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-text-subtle" aria-hidden="true" />
          <span aria-current="page" className="text-text">
            {GUIDE_TITLE}
          </span>
        </nav>

        <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
          {GUIDE_TITLE}
        </h1>

        <div className="grid gap-4 md:grid-cols-2 md:gap-6">
          {[
            { title: BUY_TITLE, steps: BUY_STEPS },
            { title: SELL_TITLE, steps: SELL_STEPS },
          ].map((group) => (
            <section key={group.title} className={`${CARD} flex flex-col gap-4 p-4 md:p-6`}>
              <h2 className={CARD_TITLE}>{group.title}</h2>
              <GuideSteps steps={group.steps} marker="number" />
            </section>
          ))}
        </div>

        <section className={`${CARD} overflow-hidden`}>
          <div className="px-4 pt-4 pb-3 md:px-6 md:pt-6">
            <h2 className={CARD_TITLE}>{SETTINGS_TITLE}</h2>
            <p className="mt-0.5 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
              เปลี่ยนได้ทุกเมื่อในหน้าบัญชี
            </p>
          </div>
          <ul className="divide-y divide-border border-t border-border">
            {SETTINGS.map((setting) => {
              const Icon = GUIDE_ICONS[setting.icon];
              return (
                <li key={setting.href}>
                  <Link
                    href={setting.href}
                    className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-muted md:px-6"
                  >
                    <Icon className="h-[22px] w-[22px] shrink-0 text-text" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] leading-[24px] font-medium text-text">
                        {setting.title}
                      </span>
                      <span className="block text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                        {setting.description}
                      </span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-text-subtle" aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section className={`${CARD} overflow-hidden`}>
          <h2 className={`${CARD_TITLE} px-4 pt-4 pb-3 md:px-6 md:pt-6`}>{FAQ_TITLE}</h2>
          <div className="divide-y divide-border border-t border-border">
            {FAQ.map((item) => (
              <details key={item.question} className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 md:px-6 [&::-webkit-details-marker]:hidden">
                  <h3 className="flex-1 text-[15px] leading-[24px] font-medium text-text group-open:text-primary">
                    {item.question}
                  </h3>
                  <ChevronDown
                    className="h-5 w-5 shrink-0 text-text-muted transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="px-4 pb-3.5 text-[15px] leading-[24px] text-text-muted md:px-6">
                  {item.answer}
                </p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </MarketplaceShell>
  );
}
