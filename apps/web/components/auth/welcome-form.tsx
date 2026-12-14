"use client";

import { AlertTriangle, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { acknowledgePoliciesAction } from "@/app/welcome/actions";
import { SiteBanner } from "@/components/layout/site-banner";
import { BrandMark } from "@/components/ui/brand-icons";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { LogoutButton } from "./logout-button";

export interface WelcomeFormProps {
  isPolicyUpdate: boolean;
  nextPath: string;
  policyDateLabel: string;
  changes: readonly string[];
}

export function WelcomeForm({
  isPolicyUpdate,
  nextPath,
  policyDateLabel,
  changes,
}: WelcomeFormProps) {
  const [acked, setAcked] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!acked) {
      setFieldError("กรุณาติ๊กรับทราบข้อกำหนดและประกาศความเป็นส่วนตัวก่อนใช้งานต่อ");
      return;
    }
    setFieldError(null);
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

      <main className="mx-auto flex w-full max-w-[520px] flex-1 flex-col justify-center px-4 py-8">
        <div className="rounded-[24px] border border-border bg-surface p-6 shadow-sm md:p-8">
          <div className="flex items-center gap-3">
            <BrandMark size={40} />
            <div>
              <h1 className="text-[20px] leading-[30px] font-semibold text-text md:text-[26px] md:leading-[36px] md:font-bold">
                {isPolicyUpdate ? "ข้อกำหนดมีการเปลี่ยนแปลง" : "ยินดีต้อนรับสู่ตลาดหอ"}
              </h1>
              <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[24px]">
                {isPolicyUpdate
                  ? `ฉบับปรับปรุง ${policyDateLabel} · กรุณารับทราบก่อนใช้งานต่อ`
                  : "ก่อนเริ่มต้น โปรดอ่านสรุปกติกาและวิธีดูแลข้อมูลของคุณ"}
              </p>
            </div>
          </div>

          {isPolicyUpdate ? (
            <section className="mt-5 rounded-[14px] bg-primary-soft/50 p-4">
              <h2 className="text-[14px] leading-[20px] font-semibold text-primary md:text-[15px] md:leading-[24px]">
                สิ่งที่เปลี่ยนแปลง
              </h2>
              <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14px] leading-[22px] text-text md:text-[15px] md:leading-[24px]">
                {changes.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </section>
          ) : (
            <section className="mt-5 flex flex-col gap-2.5 rounded-[14px] bg-bg p-4 text-[14px] leading-[22px] text-text md:text-[15px] md:leading-[24px]">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p>ตลาดหอไม่รับชำระเงินและไม่เป็นตัวกลาง ผู้ซื้อผู้ขายนัดรับของกันเองในหอพัก</p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p>รูปสินค้าและช่องทางติดต่อในประกาศจะถูกลบถาวรเมื่อประกาศสิ้นสุด</p>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <p>บันทึกการใช้งานถูกเก็บอย่างน้อย 90 วันตาม พ.ร.บ. คอมพิวเตอร์</p>
              </div>
            </section>
          )}

          {bannerError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-3 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{bannerError}</p>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-5">
            <Checkbox
              id="ack-policies"
              checked={acked}
              onChange={(checked) => {
                setAcked(checked);
                if (checked) setFieldError(null);
              }}
              error={fieldError ?? undefined}
              label={
                <span>
                  ฉันได้รับทราบ{" "}
                  <Link
                    href="/legal/terms"
                    target="_blank"
                    className="font-medium text-primary underline underline-offset-2"
                  >
                    ข้อกำหนดการใช้งาน
                  </Link>{" "}
                  และ{" "}
                  <Link
                    href="/legal/privacy"
                    target="_blank"
                    className="font-medium text-primary underline underline-offset-2"
                  >
                    ประกาศความเป็นส่วนตัว
                  </Link>{" "}
                  แล้ว
                </span>
              }
            />

            <Button type="submit" variant="primary" size="lg" fullWidth loading={pending}>
              {pending ? "กำลังบันทึก…" : "รับทราบและเริ่มใช้งาน"}
            </Button>
          </form>

          <div className="mt-4 flex flex-col items-center gap-1 border-t border-border pt-4">
            <LogoutButton variant="ghost" size="sm" />
            <p className="text-[12px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
              ออกจากระบบแล้วยังดูประกาศได้ตามปกติ
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
