"use client";

import { AlertTriangle, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { AdminAuditFooterNote } from "@/components/admin/admin-badges";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";

/**
 * Footer line of every admin confirmation dialog. access_logs store the acting admin's user ID
 * (not a name), so the line says "รหัสผู้ดูแล".
 */
export const ADMIN_DIALOG_AUDIT_TEXT = "การกระทำนี้จะถูกบันทึกใน access log พร้อมรหัสผู้ดูแล";

/** 520 px admin dialog with the large title and 28 px padding. */
export function AdminDialog({
  open,
  onClose,
  loading,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onClose={loading ? () => {} : onClose}
      dismissible={!loading}
      title={title}
      titleSize="lg"
      paddingClass="p-7"
      maxWidthClass="max-w-[520px]"
    >
      {children}
    </Dialog>
  );
}

/** Borderless grey card naming what the dialog acts on: a 48 px tile, a title and one muted line. */
export function AdminDialogSummary({
  media,
  title,
  line,
}: {
  media: ReactNode;
  title: ReactNode;
  line: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 rounded-[12px] bg-bg p-3">
      {media}
      <div className="min-w-0 flex-1">
        <p className="truncate text-[16px] leading-[24px] font-medium text-text">{title}</p>
        <p className="mt-0.5 text-[15px] leading-[22px] text-text-muted">{line}</p>
      </div>
    </div>
  );
}

export interface AdminDialogEffect {
  icon: LucideIcon;
  /** `danger` marks the effects that delete something. */
  tone?: "muted" | "danger";
  text: ReactNode;
}

/** "เมื่อ…แล้ว" heading with the list of what will happen. */
export function AdminDialogEffects({
  title,
  effects,
}: {
  title: string;
  effects: readonly AdminDialogEffect[];
}) {
  return (
    <div className="flex flex-col gap-2.5">
      <p className="text-[15px] leading-[24px] font-medium text-text">{title}</p>
      <ul className="flex flex-col gap-2.5">
        {effects.map((effect, i) => {
          const Icon = effect.icon;
          return (
            <li key={i} className="flex items-start gap-2.5 text-[15px] leading-[22px] text-text">
              <Icon
                className={[
                  "mt-0.5 h-[18px] w-[18px] shrink-0",
                  effect.tone === "danger" ? "text-danger" : "text-text-muted",
                ].join(" ")}
                aria-hidden="true"
              />
              <span>{effect.text}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Bordered box around one checkbox option. */
export function AdminDialogOption({ children }: { children: ReactNode }) {
  return <div className="rounded-[12px] border border-border p-3.5">{children}</div>;
}

/** Bold first line of a checkbox option label. */
export function AdminOptionLabel({ children }: { children: ReactNode }) {
  return <span className="font-medium text-text">{children}</span>;
}

export function AdminDialogError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[15px] leading-[22px] text-danger"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}

/** Outlined "ยกเลิก" then the confirm button, right-aligned, followed by the audit line. */
export function AdminDialogFooter({
  onCancel,
  loading,
  confirm,
  auditText = ADMIN_DIALOG_AUDIT_TEXT,
}: {
  onCancel: () => void;
  loading: boolean;
  confirm: ReactNode;
  auditText?: string;
}) {
  return (
    <>
      <div className="flex items-center justify-end gap-2.5">
        <Button variant="secondary" onClick={onCancel} disabled={loading}>
          ยกเลิก
        </Button>
        {confirm}
      </div>
      <AdminAuditFooterNote text={auditText} />
    </>
  );
}
