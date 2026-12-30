"use client";

import { LIMITS } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Ban,
  Clock,
  FileText,
  LayoutGrid,
  Lock,
  MessageCircle,
  Share2,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { acknowledgePoliciesAction } from "@/app/welcome/actions";
import { SiteBanner } from "@/components/layout/site-banner";
import { BrandMark } from "@/components/ui/brand-icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { PolicyChangeIcon, PolicyChangeItem } from "@/content/policy-changes";
import { OFFLINE_BANNER_COPY } from "@/lib/copy/errors";
import { isNextControlFlowError } from "@/lib/safe-action";
import { DesktopBrandPanel } from "./desktop-brand-panel";
import { LogoutButton } from "./logout-button";

export interface WelcomeFormProps {
  isPolicyUpdate: boolean;
  nextPath: string;
  policyDateLabel: string;
  changes: readonly PolicyChangeItem[];
}

type SummaryTone = "success" | "info" | "primary" | "danger";
type SummaryIcon = PolicyChangeIcon | "ban";

interface SummaryRowItem {
  title: string;
  description: string;
  icon: SummaryIcon;
  tone: SummaryTone;
}

const TONE_CLASSES: Record<SummaryTone, string> = {
  success: "bg-success-soft text-success",
  info: "bg-info-soft text-info",
  primary: "bg-primary-soft text-primary",
  danger: "bg-danger-soft text-danger",
};

const ICON_COMPONENTS: Record<SummaryIcon, LucideIcon> = {
  shield: ShieldCheck,
  clock: Clock,
  lock: Lock,
  ban: Ban,
  grid: LayoutGrid,
  message: MessageCircle,
  share: Share2,
};

const GRACE_DAYS = Math.max(1, Math.round(LIMITS.graceHours / 24));

const ONBOARDING_SUMMARY_ITEMS: readonly SummaryRowItem[] = [
  {
    title: "ซื้อขายกันเองนอกแพลตฟอร์ม",
    description: "เราไม่รับชำระเงิน นัดดูของจริงก่อนโอนทุกครั้ง",
    icon: "shield",
    tone: "success",
  },
  {
    title: `ประกาศแสดง ${LIMITS.listingDays} วัน`,
    description: `ต่ออายุได้ภายใน ${GRACE_DAYS} วัน หลังจากนั้นรูปภาพจะถูกลบถาวร`,
    icon: "clock",
    tone: "info",
  },
  {
    title: "ช่องทางติดต่อเห็นเฉพาะผู้ที่เข้าสู่ระบบ",
    description: "และจะถูกลบทันทีเมื่อประกาศสิ้นสุด",
    icon: "lock",
    tone: "primary",
  },
  {
    title: "ห้ามขายสินค้าต้องห้าม",
    description: "เช่น บุหรี่ไฟฟ้า ยา อาวุธ และของปลอม",
    icon: "ban",
    tone: "danger",
  },
];

export function WelcomeForm({
  isPolicyUpdate,
  nextPath,
  policyDateLabel,
  changes,
}: WelcomeFormProps) {
  const [ackTos, setAckTos] = useState(false);
  const [ackPrivacy, setAckPrivacy] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const bothAcked = ackTos && ackPrivacy;
  const summaryItems: readonly SummaryRowItem[] = isPolicyUpdate
    ? changes
    : ONBOARDING_SUMMARY_ITEMS;
  const submitLabel = pending
    ? "กำลังบันทึก…"
    : isPolicyUpdate
      ? "รับทราบและใช้งานต่อ"
      : "รับทราบและเริ่มใช้งาน";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bothAcked || pending) return;
    setBannerError(null);
    startTransition(async () => {
      try {
        const result = await acknowledgePoliciesAction(nextPath, !isPolicyUpdate);
        if (result && !result.ok) {
          setBannerError(result.error);
        }
      } catch (err) {
        if (isNextControlFlowError(err)) throw err;
        setBannerError(OFFLINE_BANNER_COPY);
      }
    });
  }

  return (
    <div className="flex min-h-dvh flex-col bg-bg lg:flex-row">
      <DesktopBrandPanel />

      <div className="flex min-w-0 flex-1 flex-col bg-bg">
        <SiteBanner />

        <main className="flex flex-1 flex-col lg:items-center lg:px-8 lg:py-6">
          <div className="flex flex-1 flex-col lg:my-auto lg:w-full lg:max-w-[520px] lg:flex-none">
            <form onSubmit={handleSubmit} className="flex flex-1 flex-col justify-between lg:flex-none">
              <div className="flex flex-1 flex-col justify-between lg:rounded-[20px] lg:border lg:border-border lg:bg-surface lg:p-8">
                <div className="mx-auto flex w-full max-w-[520px] flex-col gap-5 px-6 pt-8 pb-6 lg:max-w-none lg:gap-4 lg:p-0">
                  <div className="lg:hidden" aria-hidden="true">
                    {isPolicyUpdate ? (
                      <span className="inline-flex h-14 w-14 items-center justify-center rounded-[16px] bg-primary text-on-primary">
                        <FileText className="h-[30px] w-[30px] stroke-[1.9]" />
                      </span>
                    ) : (
                      <BrandMark size={56} />
                    )}
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <h1 className="text-[26px] leading-[36px] font-bold text-text">
                      {isPolicyUpdate ? "ข้อกำหนดมีการเปลี่ยนแปลง" : "ยินดีต้อนรับสู่ตลาดหอ"}
                    </h1>
                    <p className="text-[15px] leading-[24px] text-text-muted">
                      {isPolicyUpdate
                        ? `เราปรับข้อกำหนดการใช้งาน และประกาศความเป็นส่วนตัว (ฉบับ ${policyDateLabel}) อ่านสิ่งที่เปลี่ยน แล้วรับทราบเพื่อใช้งานต่อ`
                        : "ตลาดซื้อขายของมือสองสำหรับนิสิตหอพักจุฬาฯ ก่อนเริ่มใช้งาน โปรดอ่านและรับทราบข้อตกลง"}
                    </p>
                  </div>

                  {isPolicyUpdate ? (
                    <h2 className="text-[15px] leading-[24px] font-medium text-text">สิ่งที่เปลี่ยน</h2>
                  ) : null}

                  <section
                    aria-label={isPolicyUpdate ? "สรุปสิ่งที่เปลี่ยนแปลง" : "สรุปกติกาตลาดหอ"}
                    className="rounded-[14px] border border-border bg-surface p-4 lg:p-3.5"
                  >
                    <ul className="flex flex-col gap-4 lg:gap-3">
                      {summaryItems.map((item) => {
                        const Icon = ICON_COMPONENTS[item.icon];
                        return (
                          <li key={item.title} className="flex items-start gap-3">
                            <span
                              className={[
                                "inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                                TONE_CLASSES[item.tone],
                              ].join(" ")}
                              aria-hidden="true"
                            >
                              <Icon className="h-[18px] w-[18px]" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="text-[15px] leading-[24px] font-medium text-text">
                                {item.title}
                              </p>
                              <p className="mt-0.5 text-[13px] leading-[20px] text-text-muted lg:text-[15px] lg:leading-[22px]">
                                {item.description}
                              </p>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </section>

                  {isPolicyUpdate ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] leading-[20px] lg:text-[15px] lg:leading-[22px]">
                      <p className="text-primary">
                        อ่านฉบับเต็ม:{" "}
                        <Link
                          href="/legal/terms"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          ข้อกำหนดการใช้งาน
                        </Link>
                        {" · "}
                        <Link
                          href="/legal/privacy"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="hover:underline"
                        >
                          ประกาศความเป็นส่วนตัว
                        </Link>
                      </p>
                      <Link href="/me/privacy" className="text-text-muted hover:text-primary hover:underline">
                        จัดการข้อมูลหรือลบบัญชี
                      </Link>
                    </div>
                  ) : null}

                  <div className="flex flex-col gap-5 lg:gap-3">
                    <Checkbox
                      id="ack-tos"
                      checked={ackTos}
                      disabled={pending}
                      onChange={setAckTos}
                      label={
                        <span>
                          ฉันได้อ่านและรับทราบ{" "}
                          <Link
                            href="/legal/terms"
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-primary underline underline-offset-2"
                          >
                            ข้อกำหนดการใช้งาน
                          </Link>
                        </span>
                      }
                    />

                    <Checkbox
                      id="ack-privacy"
                      checked={ackPrivacy}
                      disabled={pending}
                      onChange={setAckPrivacy}
                      label={
                        <span>
                          ฉันได้อ่านและรับทราบ{" "}
                          <Link
                            href="/legal/privacy"
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="text-primary underline underline-offset-2"
                          >
                            ประกาศความเป็นส่วนตัว
                          </Link>
                        </span>
                      }
                    />
                  </div>

                  {!isPolicyUpdate ? (
                    <p className="text-[12px] leading-[18px] text-text-muted lg:text-[14px] lg:leading-[20px]">
                      การกดรับทราบเป็นการยืนยันว่าคุณได้รับแจ้งข้อมูลแล้ว ไม่ใช่การให้ความยินยอม
                    </p>
                  ) : null}

                  {bannerError ? (
                    <div
                      role="alert"
                      className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-3 text-[13px] leading-[20px] text-danger lg:text-[15px] lg:leading-[22px]"
                    >
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                      <p>{bannerError}</p>
                    </div>
                  ) : null}
                </div>

                <div className="sticky bottom-0 border-t border-border bg-surface px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] lg:static lg:mt-4 lg:border-t-0 lg:bg-transparent lg:p-0">
                  <div className="mx-auto flex w-full max-w-[520px] flex-col gap-2 lg:max-w-none">
                    <Button
                      type="submit"
                      variant="primary"
                      size="lg"
                      fullWidth
                      disabled={!bothAcked}
                      loading={pending}
                    >
                      {submitLabel}
                    </Button>
                    <div className="lg:hidden">
                      <LogoutButton variant="ghost" size="lg" fullWidth showIcon={false} />
                    </div>
                  </div>
                </div>
              </div>
            </form>

            <div className="mt-3 hidden items-center justify-center gap-4 lg:flex">
              {isPolicyUpdate ? (
                <Link href="/me/privacy" className="text-[14px] text-text-muted hover:text-primary hover:underline">
                  จัดการข้อมูลหรือลบบัญชี
                </Link>
              ) : null}
              <LogoutButton variant="ghost" size="sm" showIcon={false} />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
