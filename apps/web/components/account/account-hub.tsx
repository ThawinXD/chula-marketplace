"use client";

import type { MeResponse } from "@chula-marketplace/shared";
import {
  BadgeCheck,
  ChevronRight,
  Download,
  FileText,
  LayoutGrid,
  LogOut,
  Pencil,
  ShieldCheck,
  Smartphone,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Avatar } from "@/components/ui/avatar";
import { buttonClasses } from "@/components/ui/button";
import { dataExportStatus } from "@/lib/copy/data-export";
import { maskEmail } from "@/lib/format";
import { clearHeaderProfile } from "@/lib/header-profile";

export function AccountHub({
  me,
  sessionCount,
}: {
  me: MeResponse;
  sessionCount: number | null;
}) {
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  const displayName = me.profile.customName ?? me.profile.publicName ?? "สมาชิกตลาดหอ";
  const masked = maskEmail(me.email);
  const exportStatus = dataExportStatus(me.dataExport);

  async function handleLogout() {
    if (loggingOut) return;
    setLoggingOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } finally {
      clearHeaderProfile();
      router.push("/");
      router.refresh();
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[680px] flex-col gap-4 md:mx-0">
      <div className="hidden md:block">
        <h1 className="text-[24px] leading-[32px] font-bold text-text">บัญชีของฉัน</h1>
        <p className="mt-1 text-[15px] leading-[22px] text-text-muted">
          จัดการโปรไฟล์ ประกาศ อุปกรณ์ และความเป็นส่วนตัวของบัญชีคุณ
        </p>
      </div>

      {/* Profile summary card */}
      <section className="flex items-center gap-3.5 rounded-[16px] border border-border bg-surface p-4 md:p-5">
        <Avatar src={me.profile.avatarUrl} name={displayName} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[17px] leading-[24px] font-semibold text-text">
            {displayName}
          </p>
          {me.email ? (
            <p className="mt-0.5 truncate text-[13px] leading-[18px] text-text-muted md:text-[14px]">
              {masked}
            </p>
          ) : null}
          {me.profile.isChulaVerified ? (
            <p className="mt-1 inline-flex items-center gap-1 text-[12px] leading-[18px] font-medium text-primary md:text-[13px]">
              <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
            </p>
          ) : (
            <p className="mt-1 text-[12px] leading-[18px] text-text-muted md:text-[13px]">
              สมาชิกตลาดหอ
            </p>
          )}
        </div>
        <Link
          href="/me/profile"
          className={buttonClasses({ variant: "secondary", size: "sm" })}
        >
          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
          <span>แก้ไข</span>
        </Link>
      </section>

      {/* Listings & devices card */}
      <section className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
        <Link
          href="/me/listings"
          className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] leading-[22px] font-medium text-text">
            <LayoutGrid className="h-5 w-5 text-text-muted" aria-hidden="true" />
            <span>ประกาศของฉัน</span>
          </span>
          <span className="flex items-center gap-2 text-[14px] leading-[20px] text-text-muted">
            <span>
              {me.quota.live}/{me.quota.max}
            </span>
            <ChevronRight className="h-4 w-4 text-text-subtle" aria-hidden="true" />
          </span>
        </Link>

        <Link
          href="/me/sessions"
          className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
        >
          <span className="flex items-center gap-3 text-[15px] leading-[22px] font-medium text-text">
            <Smartphone className="h-5 w-5 text-text-muted" aria-hidden="true" />
            <span>อุปกรณ์ที่เข้าสู่ระบบ</span>
          </span>
          <span className="flex items-center gap-2 text-[14px] leading-[20px] text-text-muted">
            {sessionCount !== null ? <span>{sessionCount} อุปกรณ์</span> : null}
            <ChevronRight className="h-4 w-4 text-text-subtle" aria-hidden="true" />
          </span>
        </Link>
      </section>

      {/* Privacy & legal group */}
      <div className="flex flex-col gap-2">
        <h2 className="px-1 text-[13px] leading-[18px] font-semibold text-text-muted md:text-[14px]">
          ข้อมูลและความเป็นส่วนตัว
        </h2>
        <section className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
          <Link
            href="/me/privacy"
            className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
          >
            <span className="flex items-center gap-3 text-[15px] leading-[22px] font-medium text-text">
              <Download className="h-5 w-5 text-text-muted" aria-hidden="true" />
              <span>ดาวน์โหลดข้อมูลของฉัน</span>
            </span>
            <span className="flex items-center gap-2 text-[14px] leading-[20px] text-text-muted">
              <span className={exportStatus.exhausted ? "text-warning" : undefined}>{exportStatus.short}</span>
              <ChevronRight className="h-4 w-4 text-text-subtle" aria-hidden="true" />
            </span>
          </Link>

          <Link
            href="/legal/terms"
            className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
          >
            <span className="flex items-center gap-3 text-[15px] leading-[22px] font-medium text-text">
              <FileText className="h-5 w-5 text-text-muted" aria-hidden="true" />
              <span>ข้อกำหนดการใช้งาน</span>
            </span>
            <ChevronRight className="h-4 w-4 text-text-subtle" aria-hidden="true" />
          </Link>

          <Link
            href="/legal/privacy"
            className="flex min-h-[54px] items-center justify-between gap-3 px-4 py-3 hover:bg-surface-muted transition-colors"
          >
            <span className="flex items-center gap-3 text-[15px] leading-[22px] font-medium text-text">
              <ShieldCheck className="h-5 w-5 text-text-muted" aria-hidden="true" />
              <span>ประกาศความเป็นส่วนตัว</span>
            </span>
            <ChevronRight className="h-4 w-4 text-text-subtle" aria-hidden="true" />
          </Link>
        </section>
      </div>

      {/* Sign out & delete account */}
      <section className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
        <button
          type="button"
          disabled={loggingOut}
          onClick={() => void handleLogout()}
          className="flex min-h-[54px] w-full items-center gap-3 px-4 py-3 text-left text-[15px] leading-[22px] font-medium text-text hover:bg-surface-muted transition-colors disabled:opacity-60 cursor-pointer"
        >
          <LogOut className="h-5 w-5 text-text-muted" aria-hidden="true" />
          <span>{loggingOut ? "กำลังออกจากระบบ…" : "ออกจากระบบ"}</span>
        </button>

        <Link
          href="/me/privacy?delete=1"
          className="flex min-h-[54px] items-center gap-3 px-4 py-3 text-[15px] leading-[22px] font-medium text-danger hover:bg-danger-soft/45 transition-colors"
        >
          <Trash2 className="h-5 w-5" aria-hidden="true" />
          <span>ลบบัญชี</span>
        </Link>
      </section>
    </div>
  );
}
