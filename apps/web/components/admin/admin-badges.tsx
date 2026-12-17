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
  ADMIN_REPORT_REASON_SHORT,
  ADMIN_USER_STATUS_LABELS,
  ANNOUNCEMENT_PHASE_LABELS,
  TAKEDOWN_STATUS_LABELS,
  adminItemStatusLabel,
} from "@/lib/copy/admin";

export function AdminItemStatusBadge({
  phase,
  status,
}: {
  phase: Phase;
  status: ItemStatus;
}) {
  const label = adminItemStatusLabel(phase, status);
  if (phase === "UNDER_REVIEW" || phase === "GRACE") return <Badge tone="amber">{label}</Badge>;
  if (phase === "LIVE") return <Badge tone="green">{label}</Badge>;
  if (phase === "DUE_FOR_PURGE") return <Badge tone="gray">{label}</Badge>;
  if (status === "REMOVED_BY_ADMIN") return <Badge tone="red">{label}</Badge>;
  if (status === "SOLD") return <Badge tone="green">{label}</Badge>;
  return <Badge tone="gray">{label}</Badge>;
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

/** Footer line of an admin detail panel or dialog. */
export function AdminAuditFooterNote({
  text = "ทุกการกระทำของผู้ดูแลจะถูกบันทึกใน access log",
}: {
  text?: string;
}) {
  return (
    <p className="flex items-start gap-1.5 text-[15px] leading-[22px] text-text-muted">
      <Info className="mt-[3px] h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </p>
  );
}
