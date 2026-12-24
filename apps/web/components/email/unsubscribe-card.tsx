"use client";

import type { EmailCategory, EmailUnsubscribeRequest } from "@chula-marketplace/shared";
import { AlertTriangle, Check, LinkIcon, MailX } from "lucide-react";
import Link from "next/link";
import { useActionState, type ReactNode } from "react";
import { unsubscribeAction, type UnsubscribeState } from "@/app/email/unsubscribe/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Button, buttonClasses } from "@/components/ui/button";
import { OFFLINE_BANNER_COPY } from "@/lib/copy/errors";
import { isNextControlFlowError } from "@/lib/safe-action";

const SETTINGS_HREF = "/me/notifications?tab=email";
const SETTINGS_PATH_LABEL = "บัญชี › การแจ้งเตือน";

export const UNSUBSCRIBE_COPY: Readonly<Record<EmailCategory, { title: string; body: string }>> = {
  expiry: {
    title: "หยุดรับอีเมลเตือนประกาศหมดอายุ?",
    body: "คุณจะไม่ได้รับอีเมลเมื่อประกาศหมดอายุอีก ยังต่ออายุได้ที่หน้าประกาศของฉันตามปกติ",
  },
  moderation: {
    title: "หยุดรับอีเมลแจ้งผลการตรวจสอบประกาศ?",
    body: "คุณจะไม่ได้รับอีเมลเมื่อประกาศถูกซ่อนหรือถูกลบอีก ดูสถานะได้ที่หน้าประกาศของฉัน",
  },
};

const textClass = "text-[15px] leading-[24px] text-text-muted";

function CardFrame({
  icon,
  tone,
  title,
  children,
}: {
  icon: ReactNode;
  tone: "primary" | "success" | "warning";
  title: string;
  children: ReactNode;
}) {
  const toneClass = {
    primary: "bg-primary-soft text-primary",
    success: "bg-success-soft text-success",
    warning: "bg-warning-soft text-warning",
  }[tone];
  return (
    <div className="flex h-fit w-full max-w-[440px] flex-col items-center gap-3.5 rounded-[16px] border border-border bg-surface px-5 py-6 text-center md:px-7 md:py-8">
      <div className={`flex h-14 w-14 items-center justify-center rounded-full ${toneClass}`}>{icon}</div>
      <h1 className="text-[20px] leading-[30px] font-semibold text-text">{title}</h1>
      {children}
    </div>
  );
}

function SettingsLink() {
  return (
    <Link href={SETTINGS_HREF} className="font-medium text-primary hover:underline">
      {SETTINGS_PATH_LABEL}
    </Link>
  );
}

function BrokenLinkState({ title }: { title: string }) {
  return (
    <CardFrame tone="warning" title={title} icon={<LinkIcon className="h-7 w-7" aria-hidden="true" />}>
      <p className={textClass}>
        ลิงก์อาจคัดลอกมาไม่ครบ ตั้งค่าการแจ้งเตือนทางอีเมลได้ที่ <SettingsLink />
      </p>
      <Link href={SETTINGS_HREF} className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true })}>
        ไปที่การตั้งค่า
      </Link>
    </CardFrame>
  );
}

async function safeUnsubscribeAction(
  prevState: UnsubscribeState,
  formData: FormData,
): Promise<UnsubscribeState> {
  try {
    return await unsubscribeAction(prevState, formData);
  } catch (err) {
    if (isNextControlFlowError(err)) throw err;
    return { status: "error", message: OFFLINE_BANNER_COPY };
  }
}

/** `request` is null when the link's u/c/t parameters are missing or malformed. */
export function UnsubscribeCard({ request }: { request: EmailUnsubscribeRequest | null }) {
  const [state, formAction, pending] = useActionState<UnsubscribeState, FormData>(safeUnsubscribeAction, {
    status: "idle",
  });
  const { isOffline } = useSiteStatus();

  if (!request || state.status === "invalid") {
    return <BrokenLinkState title="ลิงก์ไม่ถูกต้อง" />;
  }
  if (state.status === "forbidden") {
    return <BrokenLinkState title="ลิงก์นี้ใช้ไม่ได้" />;
  }
  if (state.status === "done") {
    return (
      <CardFrame tone="success" title="หยุดส่งแล้ว" icon={<Check className="h-7 w-7" aria-hidden="true" />}>
        <p className={textClass} role="status">
          เปิดรับอีกครั้งได้ที่ <SettingsLink />
        </p>
        <Link href="/" className={buttonClasses({ variant: "secondary", size: "lg", fullWidth: true })}>
          กลับหน้าแรก
        </Link>
      </CardFrame>
    );
  }

  const copy = UNSUBSCRIBE_COPY[request.category];
  return (
    <CardFrame tone="primary" title={copy.title} icon={<MailX className="h-7 w-7" aria-hidden="true" />}>
      <p className={textClass}>{copy.body}</p>

      {state.status === "error" ? (
        <div
          role="alert"
          className="flex w-full items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-left text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{state.message}</p>
        </div>
      ) : null}

      <form action={formAction} className="flex w-full flex-col gap-2">
        <input type="hidden" name="u" value={request.userId} />
        <input type="hidden" name="c" value={request.category} />
        <input type="hidden" name="t" value={request.token} />
        <Button type="submit" variant="primary" size="lg" fullWidth loading={pending} disabled={isOffline}>
          หยุดรับอีเมล
        </Button>
        <Link href="/" className={buttonClasses({ variant: "ghost", size: "lg", fullWidth: true })}>
          ไม่ใช่ตอนนี้
        </Link>
      </form>
    </CardFrame>
  );
}
