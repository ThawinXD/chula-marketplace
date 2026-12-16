"use client";

import { LIMITS } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Ban,
  Clock,
  FileText,
  Image as ImageIcon,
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

function DesktopBrandPanel() {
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
      const result = await acknowledgePoliciesAction(nextPath);
      if (result && !result.ok) {
        setBannerError(result.error);
      }
    });
  }

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <SiteBanner />

      <div className="flex flex-1 flex-col lg:flex-row">
        <DesktopBrandPanel />

        <main className="flex flex-1 flex-col bg-bg lg:items-center lg:px-8 lg:py-6">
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
                    <p className="text-[13px] leading-[20px] text-primary lg:text-[15px] lg:leading-[22px]">
                      อ่านฉบับเต็ม:{" "}
                      <Link href="/legal/terms" target="_blank" className="hover:underline">
                        ข้อกำหนดการใช้งาน
                      </Link>
                      {" · "}
                      <Link href="/legal/privacy" target="_blank" className="hover:underline">
                        ประกาศความเป็นส่วนตัว
                      </Link>
                    </p>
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
                    {isPolicyUpdate ? (
                      <div className="lg:hidden">
                        <LogoutButton variant="ghost" size="lg" fullWidth showIcon={false} />
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            </form>

            <div className="mt-3 hidden lg:flex lg:justify-center">
              <LogoutButton variant="ghost" size="sm" showIcon={false} />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
