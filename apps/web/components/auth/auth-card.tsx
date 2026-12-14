"use client";

import { AlertTriangle, BadgeCheck, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { SiteBanner } from "@/components/layout/site-banner";
import { useSiteStatus } from "@/components/layout/status-provider";
import { BrandMark } from "@/components/ui/brand-icons";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { loginErrorCopy } from "@/lib/copy/errors";
import { sanitizeReturnTo } from "@/lib/format";

export interface AuthCardProps {
  mode: "login" | "signup";
  errorCode?: string | null;
  nextPath?: string | null;
}

export function AuthCard({ mode, errorCode, nextPath }: AuthCardProps) {
  const { isOffline } = useSiteStatus();
  const safeNext = sanitizeReturnTo(nextPath, "/");
  const googleHref = `/api/auth/google/start?next=${encodeURIComponent(safeNext)}`;
  const errorMessage = loginErrorCopy(errorCode);

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <SiteBanner />

      <main className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center px-4 py-8">
        <div className="rounded-[24px] border border-border bg-surface p-6 shadow-sm md:p-8">
          <div className="flex flex-col items-center text-center">
            <BrandMark size={44} />
            <h1 className="mt-3 text-[26px] leading-[36px] font-bold text-text">
              {mode === "signup" ? "สมัครสมาชิกตลาดหอ" : "ตลาดหอ"}
            </h1>
            <p className="mt-1.5 text-[15px] leading-[24px] text-text-muted">
              ซื้อขายของมือสองกับเพื่อนในหอจุฬาฯ ง่าย ปลอดภัย ไม่มีค่าธรรมเนียม
            </p>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="mt-5 flex items-start gap-2.5 rounded-[12px] bg-danger-soft px-4 py-3 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          ) : null}

          <div className="mt-6">
            <GoogleSignInButton href={googleHref} disabled={isOffline} />
          </div>

          <p className="mt-3 text-center text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            {mode === "signup"
              ? "เข้าสู่ระบบด้วย Google ครั้งแรก ระบบจะสร้างบัญชีให้อัตโนมัติและพาไปรับทราบข้อกำหนด"
              : "ยังไม่มีบัญชี? ระบบจะสร้างบัญชีให้อัตโนมัติเมื่อเข้าสู่ระบบครั้งแรก"}
          </p>

          <div className="mt-6 flex flex-col gap-3 rounded-[14px] bg-bg p-4 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
            <div className="flex items-start gap-2.5">
              <BadgeCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <p>ใช้อีเมล @student.chula.ac.th เพื่อรับป้าย “นิสิตจุฬาฯ ยืนยันแล้ว”</p>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
              <p>เราได้รับเพียงชื่อ อีเมล และรูปโปรไฟล์จาก Google ไม่เห็นรหัสผ่านของคุณ</p>
            </div>
          </div>

          <div className="mt-6 flex flex-col items-center gap-3">
            <Link
              href="/"
              className="text-[14px] leading-[20px] font-medium text-primary hover:underline md:text-[15px] md:leading-[22px]"
            >
              ดูประกาศต่อโดยไม่เข้าสู่ระบบ
            </Link>
            <p className="text-[12px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
              <Link href="/legal/terms" className="hover:text-text underline-offset-2 hover:underline">
                ข้อกำหนดการใช้งาน
              </Link>
              {" · "}
              <Link href="/legal/privacy" className="hover:text-text underline-offset-2 hover:underline">
                ประกาศความเป็นส่วนตัว
              </Link>
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
