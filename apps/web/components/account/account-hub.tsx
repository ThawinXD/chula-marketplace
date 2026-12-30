"use client";

import type { MeResponse } from "@chula-marketplace/shared";
import {
  Bell,
  ChevronRight,
  CircleHelp,
  Download,
  FileText,
  LayoutGrid,
  LogOut,
  Pencil,
  Smartphone,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatUnreadBadge } from "@/components/layout/notification-bell";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { GUIDE_HREF, GUIDE_TITLE } from "@/content/guide";
import { dataExportStatus } from "@/lib/copy/data-export";
import { maskEmail } from "@/lib/format";
import { performLogout, useHeaderProfile } from "@/lib/header-profile";

export function AccountHub({
  me,
  sessionCount,
}: {
  me: MeResponse;
  sessionCount: number | null;
}) {
  const router = useRouter();
  const { unreadNotifications } = useHeaderProfile();
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = me.profile.customName ?? me.profile.publicName ?? "สมาชิกตลาดหอ";
  const masked = maskEmail(me.email);
  const exportStatus = dataExportStatus(me.dataExport);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await performLogout();
    } finally {
      router.push("/");
      router.refresh();
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-5 md:mx-0">
      <div className="hidden md:block">
        <h1 className="text-[26px] leading-[36px] font-bold text-text">บัญชี</h1>
        <p className="mt-1 text-[15px] leading-[22px] text-text-muted">
          จัดการโปรไฟล์ ประกาศ อุปกรณ์ และความเป็นส่วนตัวของบัญชีคุณ
        </p>
      </div>

      {/* Profile summary card */}
      <section className="flex items-center gap-3.5 rounded-[14px] border border-border bg-surface p-4 md:p-5">
        <Avatar src={me.profile.avatarUrl} name={displayName} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] leading-[26px] font-semibold text-text">
            {displayName}
          </p>
          {me.email ? (
            <p className="mt-1 truncate text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
              {masked}
            </p>
          ) : null}
          {me.profile.isChulaVerified ? (
            <Badge tone="pink" className="mt-1">
              นิสิตจุฬาฯ ยืนยันแล้ว
            </Badge>
          ) : (
            <p className="mt-1 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
              สมาชิกตลาดหอ
            </p>
          )}
        </div>
        <Link
          href="/me/profile"
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-[10px] border border-border px-2.5 text-[13px] leading-[18px] font-medium text-primary transition-colors hover:bg-primary-soft/60 md:h-9 md:px-3.5 md:text-[15px] md:leading-[22px]"
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          <span>แก้ไข</span>
        </Link>
      </section>

      {/* Listings & devices card */}
      <section className="overflow-hidden rounded-[14px] border border-border bg-surface divide-y divide-border">
        <Link
          href="/me/listings"
          className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] leading-[24px] text-text">
            <LayoutGrid className="h-[22px] w-[22px] text-text" aria-hidden="true" />
            <span>ประกาศของฉัน</span>
          </span>
          <span className="flex items-center gap-2 text-[13px] leading-[20px] text-text-muted md:text-[15px]">
            <span>
              {me.quota.live}/{me.quota.max}
            </span>
            <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
          </span>
        </Link>

        <Link
          href="/me/notifications"
          className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] leading-[24px] text-text">
            <Bell className="h-[22px] w-[22px] text-text" aria-hidden="true" />
            <span>การแจ้งเตือนและอีเมล</span>
          </span>
          <span className="flex items-center gap-2">
            {unreadNotifications > 0 ? (
              <>
                <span
                  aria-hidden="true"
                  className="inline-flex h-5 min-w-[20px] items-center justify-center rounded-full bg-primary px-1.5 text-[12px] leading-[16px] font-medium text-on-primary md:text-[15px] md:leading-[20px]"
                >
                  {formatUnreadBadge(unreadNotifications)}
                </span>
                <span className="sr-only">{` ยังไม่ได้อ่าน ${unreadNotifications} รายการ`}</span>
              </>
            ) : null}
            <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
          </span>
        </Link>

        <Link
          href="/me/sessions"
          className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] leading-[24px] text-text">
            <Smartphone className="h-[22px] w-[22px] text-text" aria-hidden="true" />
            <span>อุปกรณ์ที่เข้าสู่ระบบ</span>
          </span>
          <span className="flex items-center gap-2 text-[13px] leading-[20px] text-text-muted md:text-[15px]">
            {sessionCount !== null ? <span>{sessionCount} อุปกรณ์</span> : null}
            <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
          </span>
        </Link>

        <Link
          href={GUIDE_HREF}
          className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] leading-[24px] text-text">
            <CircleHelp className="h-[22px] w-[22px] text-text" aria-hidden="true" />
            <span>{GUIDE_TITLE}</span>
          </span>
          <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
        </Link>
      </section>

      {/* Privacy & legal group */}
      <div className="flex flex-col gap-2">
        <h2 className="text-[13px] leading-[18px] font-medium text-text-muted md:text-[15px] md:leading-[22px]">
          ข้อมูลและความเป็นส่วนตัว
        </h2>
        <section className="overflow-hidden rounded-[14px] border border-border bg-surface divide-y divide-border">
          <Link
            href="/me/privacy"
            className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
          >
            <span className="flex items-center gap-3 text-[15px] leading-[24px] text-text">
              <Download className="h-[22px] w-[22px] text-text" aria-hidden="true" />
              <span>ดาวน์โหลดข้อมูลของฉัน</span>
            </span>
            <span className="flex items-center gap-2 text-[13px] leading-[20px] text-text-muted md:text-[15px]">
              <span className={exportStatus.exhausted ? "text-warning" : undefined}>{exportStatus.short}</span>
              <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
            </span>
          </Link>

          <Link
            href="/legal/terms"
            className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
          >
            <span className="flex items-center gap-3 text-[15px] leading-[24px] text-text">
              <FileText className="h-[22px] w-[22px] text-text" aria-hidden="true" />
              <span>ข้อกำหนดการใช้งาน</span>
            </span>
            <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
          </Link>

          <Link
            href="/legal/privacy"
            className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
          >
            <span className="flex items-center gap-3 text-[15px] leading-[24px] text-text">
              <FileText className="h-[22px] w-[22px] text-text" aria-hidden="true" />
              <span>ประกาศความเป็นส่วนตัว</span>
            </span>
            <ChevronRight className="h-5 w-5 text-text-subtle" aria-hidden="true" />
          </Link>
        </section>
      </div>

      {/* Sign out & delete account */}
      <section className="overflow-hidden rounded-[14px] border border-border bg-surface divide-y divide-border">
        <button
          type="button"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          className="flex min-h-[54px] w-full items-center gap-3 px-4 py-3 text-left text-[15px] leading-[24px] text-text hover:bg-surface-muted transition-colors disabled:opacity-60 cursor-pointer"
        >
          <LogOut className="h-[22px] w-[22px] text-text" aria-hidden="true" />
          <span>{loggingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</span>
        </button>

        <Link
          href="/me/privacy?delete=1"
          className="flex min-h-[54px] items-center gap-3 px-4 py-3 text-[15px] leading-[24px] text-danger hover:bg-danger-soft/45 transition-colors"
        >
          <Trash2 className="h-[22px] w-[22px]" aria-hidden="true" />
          <span>ลบบัญชี</span>
        </Link>
      </section>
    </div>
  );
}
