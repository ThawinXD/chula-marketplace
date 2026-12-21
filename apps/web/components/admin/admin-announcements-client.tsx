"use client";

import {
  LIMITS,
  type AdminAnnouncement,
  type AnnouncementRequest,
} from "@chula-marketplace/shared";
import { AlertTriangle, Megaphone, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  createAdminAnnouncementAction,
  endAdminAnnouncementAction,
  updateAdminAnnouncementAction,
} from "@/app/admin/actions";
import { AdminAnnouncementDialog } from "@/components/admin/admin-announcement-dialog";
import { AdminAnnouncementPreview } from "@/components/admin/admin-announcement-preview";
import { handleAdminAuthFailure } from "@/components/admin/admin-auth-redirect";
import { runSafeAction } from "@/lib/safe-action";
import {
  AdminAnnouncementPhaseBadge,
  AdminAuditFooterNote,
} from "@/components/admin/admin-badges";
import {
  AdminActionsRow,
  AdminDetailEmpty,
  AdminDetailHero,
  AdminDetailPanel,
  AdminDetailRowCard,
  AdminDivider,
  AdminInfoNotice,
  AdminListPanel,
  AdminListRow,
  AdminPageHeader,
  AdminSectionTitle,
  AdminSplitLayout,
} from "@/components/admin/admin-primitives";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { chipClasses } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { adminErrorCopy, shortHexId } from "@/lib/copy/admin";
import {
  clipThaiTitle,
  formatThaiShortDate,
  formatThaiShortDateTime,
  formatTimeUntilThai,
} from "@/lib/format";

export function AdminAnnouncementsClient({
  activeTab,
  announcements,
  currentAnnouncements,
  nowIso,
}: {
  activeTab: "current" | "ended";
  announcements: AdminAnnouncement[];
  currentAnnouncements: AdminAnnouncement[];
  nowIso: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const nowDate = useMemo(() => new Date(nowIso), [nowIso]);
  const returnPath =
    activeTab === "ended" ? "/admin/announcements?tab=ended" : "/admin/announcements";

  const [selectedId, setSelectedId] = useState<string | null>(() => announcements[0]?.id ?? null);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [dialogNowIso, setDialogNowIso] = useState(nowIso);
  const [editing, setEditing] = useState<AdminAnnouncement | null>(null);
  const [endConfirmOpen, setEndConfirmOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [mutating, startTransition] = useTransition();

  const [prevTab, setPrevTab] = useState(activeTab);
  if (activeTab !== prevTab) {
    setPrevTab(activeTab);
    setSelectedId(announcements[0]?.id ?? null);
    setBannerError(null);
    setDialogError(null);
    setFormOpen(false);
    setEditing(null);
    setEndConfirmOpen(false);
  }

  const activeAnnouncement = useMemo(
    () => announcements.find((a) => a.id === selectedId) ?? announcements[0] ?? null,
    [announcements, selectedId],
  );

  function formatOverlapError(details?: Record<string, unknown>): string {
    const conflictingId =
      details && typeof details.conflictingId === "string" ? details.conflictingId : null;
    const conflict = conflictingId
      ? currentAnnouncements.find((a) => a.id === conflictingId)
      : undefined;
    if (conflict) {
      const snippet = clipThaiTitle(conflict.message, 25);
      const range = `${formatThaiShortDate(conflict.startsAt)}–${formatThaiShortDate(conflict.endsAt)}`;
      return adminErrorCopy("ANNOUNCEMENT_OVERLAP", "announcement", {
        overlapMessage: `ช่วงเวลานี้ทับกับข้อความ “${snippet}” (${range}) แสดงได้ครั้งละหนึ่งข้อความ ปรับเวลา หรือหยุดหรือยกเลิกข้อความนั้นก่อน`,
      });
    }
    return adminErrorCopy("ANNOUNCEMENT_OVERLAP", "announcement");
  }

  function handleFormSubmit(payload: {
    mode: "create" | "edit";
    id?: string;
    data: AnnouncementRequest;
  }) {
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await runSafeAction(() =>
        payload.mode === "edit" && payload.id
          ? updateAdminAnnouncementAction(payload.id, payload.data)
          : createAdminAnnouncementAction(payload.data),
      );

      if (res.ok) {
        setFormOpen(false);
        setEditing(null);
        setSelectedId(res.data.id);
        showToast(
          payload.mode === "edit" ? "บันทึกข้อความแจ้งข่าวแล้ว" : "สร้างข้อความแจ้งข่าวแล้ว",
        );
        if (activeTab !== "current") {
          router.push("/admin/announcements?tab=current");
        } else {
          router.refresh();
        }
        return;
      }

      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setFormOpen(false);
        setEditing(null);
        return;
      }
      if (res.code === "ANNOUNCEMENT_OVERLAP") {
        setDialogError(formatOverlapError(res.details));
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setFormOpen(false);
        setEditing(null);
        setBannerError(adminErrorCopy(res.code, "announcement"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, "announcement"));
    });
  }

  function handleEndConfirm() {
    if (!activeAnnouncement) return;
    const target = activeAnnouncement;
    const wasLive = target.phase === "LIVE";
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await runSafeAction(() => endAdminAnnouncementAction(target.id));
      if (res.ok) {
        setEndConfirmOpen(false);
        showToast(wasLive ? "หยุดแสดงข้อความแล้ว" : "ยกเลิกข้อความที่ตั้งเวลาไว้แล้ว");
        router.refresh();
        return;
      }
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setEndConfirmOpen(false);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setEndConfirmOpen(false);
        setBannerError(adminErrorCopy(res.code, "announcement"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, "announcement"));
    });
  }

  return (
    <div>
      <AdminPageHeader
        title="แจ้งข่าวทั้งเว็บ"
        subtitle="ข้อความสั้นใต้ส่วนหัวของทุกหน้า แสดงครั้งละหนึ่งข้อความตามเวลาที่ตั้ง ไม่ปิดการใช้งานส่วนใด"
        actions={
          <>
            <Link
              href="/admin/announcements?tab=current"
              className={chipClasses(activeTab === "current")}
            >
              กำลังแสดงและตั้งเวลา ({currentAnnouncements.length})
            </Link>
            <Link
              href="/admin/announcements?tab=ended"
              className={chipClasses(activeTab === "ended")}
            >
              สิ้นสุดแล้ว
            </Link>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setEditing(null);
                setDialogError(null);
                setDialogNowIso(new Date().toISOString());
                setFormOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>สร้างข้อความ</span>
            </Button>
          </>
        }
      />

      {bannerError ? (
        <div className="mb-4">
          <AdminInfoNotice tone="warning">{bannerError}</AdminInfoNotice>
        </div>
      ) : null}

      {announcements.length === 0 ? (
        <AdminDetailEmpty
          message={
            activeTab === "current"
              ? "ยังไม่มีข้อความที่กำลังแสดงหรือตั้งเวลาไว้"
              : `ยังไม่มีข้อความที่สิ้นสุดใน ${LIMITS.endedRetentionDays} วันที่ผ่านมา`
          }
        />
      ) : (
        <AdminSplitLayout
          list={
            <AdminListPanel>
              {announcements.map((item) => {
                const isWarning = item.tone === "WARNING";
                return (
                  <AdminListRow
                    key={item.id}
                    selected={activeAnnouncement?.id === item.id}
                    onClick={() => {
                      setSelectedId(item.id);
                      setBannerError(null);
                    }}
                    media={
                      <div
                        className={[
                          "flex h-12 w-12 shrink-0 items-center justify-center rounded-[8px]",
                          isWarning ? "bg-warning-soft text-warning" : "bg-info-soft text-info",
                        ].join(" ")}
                      >
                        {isWarning ? (
                          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
                        ) : (
                          <Megaphone className="h-6 w-6" aria-hidden="true" />
                        )}
                      </div>
                    }
                    title={item.message}
                    subtitle={`${isWarning ? "เตือน" : "ข้อมูล"} · ${formatThaiShortDateTime(item.startsAt)} – ${formatThaiShortDateTime(item.endsAt)}`}
                    status={<AdminAnnouncementPhaseBadge phase={item.phase} />}
                  />
                );
              })}
            </AdminListPanel>
          }
          detail={
            activeAnnouncement ? (
              <AdminDetailPanel>
                <AdminDetailHero
                  badges={
                    <>
                      <AdminAnnouncementPhaseBadge phase={activeAnnouncement.phase} />
                      <Badge tone={activeAnnouncement.tone === "WARNING" ? "amber" : "blue"}>
                        {activeAnnouncement.tone === "WARNING" ? "เตือน" : "ข้อมูล"}
                      </Badge>
                      <Badge tone="gray">
                        {activeAnnouncement.dismissible ? "ปิดได้" : "ปิดไม่ได้"}
                      </Badge>
                    </>
                  }
                  title={
                    activeAnnouncement.phase === "LIVE"
                      ? "ข้อความที่แสดงอยู่ตอนนี้"
                      : activeAnnouncement.phase === "SCHEDULED"
                        ? "ข้อความที่ตั้งเวลาไว้"
                        : activeAnnouncement.phase === "CANCELLED"
                          ? "ข้อความที่ยกเลิกแล้ว"
                          : "ข้อความที่สิ้นสุดแล้ว"
                  }
                  meta={
                    activeAnnouncement.phase === "LIVE"
                      ? `แสดงใต้ส่วนหัวของทุกหน้า · ${formatTimeUntilThai("หยุดเองในอีก", activeAnnouncement.endsAt, nowDate)}`
                      : activeAnnouncement.phase === "SCHEDULED"
                        ? formatTimeUntilThai(
                            "จะเริ่มแสดงอัตโนมัติในอีก",
                            activeAnnouncement.startsAt,
                            nowDate,
                          )
                        : "ไม่แสดงในแถบใต้ส่วนหัวของหน้าเว็บแล้ว"
                  }
                />

                <AdminAnnouncementPreview
                  tone={activeAnnouncement.tone}
                  message={activeAnnouncement.message}
                  hasLink={Boolean(activeAnnouncement.linkUrl)}
                  dismissible={activeAnnouncement.dismissible}
                />

                <AdminDivider />

                <div className="flex flex-col gap-[18px]">
                  <AdminSectionTitle>รายละเอียด</AdminSectionTitle>

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">ช่วงเวลา</Badge>}
                    primary={`${formatThaiShortDateTime(activeAnnouncement.startsAt)} – ${formatThaiShortDateTime(activeAnnouncement.endsAt)} (เวลาไทย)`}
                    secondary={
                      activeAnnouncement.phase === "LIVE"
                        ? "เริ่มแสดงแล้ว · หยุดเองเมื่อหมดเวลา"
                        : activeAnnouncement.phase === "SCHEDULED"
                          ? "ยังไม่เริ่มแสดง · แก้ไขหรือยกเลิกได้"
                          : "สิ้นสุดการทำงานแล้ว"
                    }
                  />

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">ลิงก์</Badge>}
                    primary={
                      activeAnnouncement.linkUrl ? (
                        <span className="break-all">{activeAnnouncement.linkUrl}</span>
                      ) : (
                        "ไม่มี"
                      )
                    }
                    secondary="ลิงก์ “อ่านเพิ่มเติม” ไม่บังคับ"
                  />

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">สร้างโดย</Badge>}
                    primary={`ผู้ดูแล ${shortHexId(activeAnnouncement.createdBy)} · ${formatThaiShortDateTime(activeAnnouncement.createdAt)}`}
                    secondary="ANNOUNCEMENT_CREATED ใน access log"
                  />

                  {activeAnnouncement.endedBy ? (
                    <AdminDetailRowCard
                      badge={<Badge tone="gray">หยุด/ยกเลิกโดย</Badge>}
                      primary={`ผู้ดูแล ${shortHexId(activeAnnouncement.endedBy)}`}
                      secondary="ANNOUNCEMENT_ENDED ใน access log"
                    />
                  ) : null}
                </div>

                {activeAnnouncement.phase === "LIVE" || activeAnnouncement.phase === "SCHEDULED" ? (
                  <AdminActionsRow>
                    {activeAnnouncement.phase === "SCHEDULED" ? (
                      <Button
                        variant="secondary"
                        disabled={mutating}
                        onClick={() => {
                          setEditing(activeAnnouncement);
                          setDialogError(null);
                          setDialogNowIso(new Date().toISOString());
                          setFormOpen(true);
                        }}
                      >
                        แก้ไขข้อความ
                      </Button>
                    ) : null}
                    <Button
                      variant="danger"
                      disabled={mutating}
                      onClick={() => {
                        setDialogError(null);
                        setEndConfirmOpen(true);
                      }}
                    >
                      {activeAnnouncement.phase === "LIVE"
                        ? "หยุดแสดงตอนนี้"
                        : "ยกเลิกข้อความที่ตั้งเวลาไว้"}
                    </Button>
                  </AdminActionsRow>
                ) : null}

                <AdminAuditFooterNote />
              </AdminDetailPanel>
            ) : (
              <AdminDetailEmpty />
            )
          }
        />
      )}

      <AdminAnnouncementDialog
        open={formOpen}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        editing={editing}
        referenceNowIso={dialogNowIso}
        loading={mutating}
        error={dialogError}
        onSubmit={handleFormSubmit}
      />

      <ConfirmDialog
        open={endConfirmOpen}
        onClose={() => {
          if (!mutating) setEndConfirmOpen(false);
        }}
        onConfirm={handleEndConfirm}
        title={
          activeAnnouncement?.phase === "LIVE"
            ? "หยุดแสดงข้อความนี้ทันที?"
            : "ยกเลิกข้อความนี้?"
        }
        description={
          <div className="flex flex-col gap-2">
            <p>
              {activeAnnouncement?.phase === "LIVE"
                ? "ผู้ใช้จะไม่เห็นแถบนี้ภายในประมาณ 30 วินาที ย้อนกลับไม่ได้ ถ้าจะแสดงอีกให้สร้างข้อความใหม่"
                : "ข้อความนี้ยังไม่เคยแสดง และจะไม่แสดงตามเวลาที่ตั้งไว้"}
            </p>
            {dialogError ? <p className="font-medium text-danger">{dialogError}</p> : null}
          </div>
        }
        confirmLabel={
          activeAnnouncement?.phase === "LIVE" ? "หยุดแสดงตอนนี้" : "ยกเลิกข้อความ"
        }
        variant="danger"
        loading={mutating}
      />
    </div>
  );
}
