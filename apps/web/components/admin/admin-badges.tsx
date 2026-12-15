"use client";

import type {
  AnnouncementPhase,
  ItemStatus,
  Phase,
  TakedownStatus,
  UserStatus,
} from "@chula-marketplace/shared";
import { Info } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  ADMIN_PHASE_LABELS,
  ADMIN_REPORT_REASON_SHORT,
  ADMIN_USER_STATUS_LABELS,
  ANNOUNCEMENT_PHASE_LABELS,
  TAKEDOWN_STATUS_LABELS,
} from "@/lib/copy/admin";

export function AdminItemStatusBadge({
  phase,
  status,
}: {
  phase: Phase;
  status: ItemStatus;
}) {
  if (phase === "UNDER_REVIEW") {
    return <Badge tone="amber">ซ่อนอัตโนมัติ / รอตรวจ</Badge>;
  }
  if (phase === "LIVE") {
    return <Badge tone="green">{ADMIN_PHASE_LABELS.LIVE}</Badge>;
  }
  if (phase === "GRACE") {
    return <Badge tone="amber">{ADMIN_PHASE_LABELS.GRACE}</Badge>;
  }
  if (phase === "DUE_FOR_PURGE") {
    return <Badge tone="gray">กำลังลบรูป</Badge>;
  }
  if (status === "REMOVED_BY_ADMIN") {
    return <Badge tone="red">ลบโดยผู้ดูแล</Badge>;
  }
  if (status === "SOLD") {
    return <Badge tone="green">ขายแล้ว</Badge>;
  }
  return <Badge tone="gray">{ADMIN_PHASE_LABELS.ENDED}</Badge>;
}

export function AdminUserStatusBadge({ status }: { status: UserStatus }) {
  if (status === "ACTIVE") return <Badge tone="green">{ADMIN_USER_STATUS_LABELS.ACTIVE}</Badge>;
  if (status === "BANNED") return <Badge tone="red">{ADMIN_USER_STATUS_LABELS.BANNED}</Badge>;
  return <Badge tone="gray">{ADMIN_USER_STATUS_LABELS.DELETED}</Badge>;
}

export function AdminReportReasonBadge({
  reason,
}: {
  reason: keyof typeof ADMIN_REPORT_REASON_SHORT;
}) {
  const tone = reason === "SCAM" || reason === "PROHIBITED_ITEM" ? "red" : "amber";
  return <Badge tone={tone}>{ADMIN_REPORT_REASON_SHORT[reason]}</Badge>;
}

export function AdminTakedownStatusBadge({ status }: { status: TakedownStatus }) {
  if (status === "PENDING") return <Badge tone="amber">{TAKEDOWN_STATUS_LABELS.PENDING}</Badge>;
  if (status === "REMOVED") return <Badge tone="red">{TAKEDOWN_STATUS_LABELS.REMOVED}</Badge>;
  return <Badge tone="gray">{TAKEDOWN_STATUS_LABELS.REJECTED}</Badge>;
}

export function AdminAnnouncementPhaseBadge({ phase }: { phase: AnnouncementPhase }) {
  if (phase === "LIVE") return <Badge tone="green">{ANNOUNCEMENT_PHASE_LABELS.LIVE}</Badge>;
  if (phase === "SCHEDULED") {
    return <Badge tone="blue">{ANNOUNCEMENT_PHASE_LABELS.SCHEDULED}</Badge>;
  }
  return <Badge tone="gray">{ANNOUNCEMENT_PHASE_LABELS[phase]}</Badge>;
}

export function AdminAuditFooterNote({ text = "ทุกการกระทำของผู้ดูแลจะถูกบันทึกใน access log" }: { text?: string }) {
  return (
    <p className="mt-2 flex items-center gap-1.5 text-[12px] leading-[18px] text-text-muted md:text-[13px]">
      <Info className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}
