"use client";

import {
  LIMITS,
  type EmailPreferences,
  type MeResponse,
  type MetaResponse,
} from "@chula-marketplace/shared";
import { AlertTriangle, Info } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { updateEmailPreferencesAction } from "@/app/me/notifications/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/components/ui/toast";
import { emailPreferencesErrorCopy } from "@/lib/copy/errors";
import { clearHeaderProfile } from "@/lib/header-profile";
import { NotificationEmailCard } from "./notification-email-card";

export function NotificationsClient({
  me,
  meta,
  nowMs,
}: {
  me: MeResponse;
  meta: MetaResponse;
  nowMs?: number;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();
  const cardHeadingId = useId();
  const expirySwitchId = useId();
  const moderationSwitchId = useId();

  const graceDays = Math.round((meta.limits?.graceHours ?? LIMITS.graceHours) / 24);

  // Missing while the API is older than this page: both default to on.
  const [emailPrefs, setEmailPrefs] = useState<EmailPreferences>(() => ({
    expiryReminders: me.emailPreferences?.expiryReminders ?? true,
    moderationNotices: me.emailPreferences?.moderationNotices ?? true,
  }));
  const [savingPref, setSavingPref] = useState<Partial<Record<keyof EmailPreferences, boolean>>>({});

  async function handleEmailPrefChange(key: keyof EmailPreferences, value: boolean) {
    if (savingPref[key] || isOffline) return;
    const previous = emailPrefs[key];
    setEmailPrefs((prefs) => ({ ...prefs, [key]: value }));
    setSavingPref((s) => ({ ...s, [key]: true }));
    try {
      const res = await updateEmailPreferencesAction({ [key]: value });
      if (res.ok) {
        setEmailPrefs((prefs) => ({ ...prefs, [key]: res.emailPreferences[key] }));
        return;
      }

      setEmailPrefs((prefs) => ({ ...prefs, [key]: previous }));
      if (res.code === "UNAUTHENTICATED") {
        clearHeaderProfile();
        router.push("/login?next=%2Fme%2Fnotifications%3Ftab%3Demail");
        return;
      }
      showToast(emailPreferencesErrorCopy(res.code), { tone: "alert" });
    } catch {
      setEmailPrefs((prefs) => ({ ...prefs, [key]: previous }));
      showToast(emailPreferencesErrorCopy("OFFLINE"), { tone: "alert" });
    } finally {
      setSavingPref((s) => ({ ...s, [key]: false }));
    }
  }

  return (
    <div className="flex w-full max-w-[560px] flex-col gap-3 md:gap-4">
      <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
        เลือกอีเมลที่ใช้รับการแจ้งเตือน และเรื่องที่อยากให้ส่ง
      </p>

      <div className="flex items-start gap-2.5 rounded-[12px] bg-info-soft p-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
        <Info className="h-5 w-5 shrink-0 text-info md:mt-0.5" aria-hidden="true" />
        <p>การปิดอีเมลไม่มีผลกับการแจ้งเตือนในเว็บ</p>
      </div>

      <section
        aria-labelledby={cardHeadingId}
        className="flex flex-col gap-3 rounded-[16px] border border-border bg-surface p-4 md:p-5"
      >
        <h2
          id={cardHeadingId}
          className="text-[15px] leading-[24px] font-medium text-text"
        >
          การแจ้งเตือนทางอีเมล
        </h2>

        {me.notificationEmail ? (
          <>
            <NotificationEmailCard
              googleEmail={me.email}
              initial={me.notificationEmail}
              isOffline={isOffline}
              initialNowMs={nowMs}
            />
            <div className="h-px w-full bg-border" aria-hidden="true" />
          </>
        ) : null}

        <Switch
          id={expirySwitchId}
          checked={emailPrefs.expiryReminders}
          disabled={isOffline || savingPref.expiryReminders === true}
          onChange={(v) => void handleEmailPrefChange("expiryReminders", v)}
          label="อีเมลเตือนประกาศหมดอายุ"
          description={`ส่งเมื่อประกาศหมดอายุ ต่ออายุได้อีก ${graceDays} วัน`}
        />

        <div className="h-px w-full bg-border" aria-hidden="true" />

        <Switch
          id={moderationSwitchId}
          checked={emailPrefs.moderationNotices}
          disabled={isOffline || savingPref.moderationNotices === true}
          onChange={(v) => void handleEmailPrefChange("moderationNotices", v)}
          label="อีเมลแจ้งผลการตรวจสอบประกาศ"
          description="ส่งเมื่อประกาศถูกซ่อนเพื่อตรวจสอบ หรือถูกผู้ดูแลลบ พร้อมเหตุผล"
        />

        {!emailPrefs.moderationNotices ? (
          <div className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft p-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <p>
              ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมลว่าประกาศถูกซ่อนหรือถูกลบเพราะอะไร ดูได้ที่หน้า
              <Link href="/me/listings" className="font-medium text-primary hover:underline">
                ประกาศของฉัน
              </Link>
            </p>
          </div>
        ) : null}

        <div className="h-px w-full bg-border" aria-hidden="true" />

        <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
          อีเมลต้อนรับส่งครั้งเดียวตอนสร้างบัญชี เราไม่ส่งอีเมลโฆษณา
        </p>
      </section>
    </div>
  );
}
