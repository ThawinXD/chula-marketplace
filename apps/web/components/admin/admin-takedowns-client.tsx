"use client";

import type {
  AdminItemDetail,
  AdminLegalHoldRequest,
  MetaResponse,
  TakedownCreateRequest,
  TakedownRejectReason,
  TakedownRequestItem,
} from "@chula-marketplace/shared";
import { FileSearch, FileText, Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  createAdminTakedownAction,
  decideAdminTakedownAction,
  fetchAdminItemDetailAction,
  setAdminLegalHoldAction,
} from "@/app/admin/actions";
import {
  AdminAuditFooterNote,
  AdminItemStatusBadge,
  AdminTakedownStatusBadge,
} from "@/components/admin/admin-badges";
import { AdminLegalHoldDialog, AdminReleaseHoldDialog } from "@/components/admin/admin-dialogs";
import {
  AdminDetailEmpty,
  AdminDetailRowCard,
  AdminInfoNotice,
  AdminPageHeader,
  AdminSplitLayout,
} from "@/components/admin/admin-primitives";
import {
  RecordTakedownDialog,
  RejectTakedownDialog,
} from "@/components/admin/admin-takedown-dialogs";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { chipClasses } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ui/listing-image";
import { useToast } from "@/components/ui/toast";
import {
  TAKEDOWN_CHANNEL_LABELS,
  TAKEDOWN_GROUND_LABELS,
  TAKEDOWN_REJECT_REASON_LABELS,
  TAKEDOWN_REQUESTER_LABELS,
  adminErrorCopy,
  shortHexId,
} from "@/lib/copy/admin";
import {
  formatPriceThb,
  formatThaiShortDate,
  formatThaiShortDateTime,
} from "@/lib/format";

export function AdminTakedownsClient({
  activeTab,
  takedowns,
  pendingCount,
  meta,
  initialRecordItemId,
  nowIso,
}: {
  activeTab: "PENDING" | "DECIDED";
  takedowns: TakedownRequestItem[];
  pendingCount: number;
  meta: MetaResponse;
  initialRecordItemId?: string;
  nowIso: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [selectedId, setSelectedId] = useState<string | null>(() => takedowns[0]?.id ?? null);
  const activeTakedown = useMemo(
    () => takedowns.find((t) => t.id === selectedId) ?? takedowns[0] ?? null,
    [takedowns, selectedId],
  );

  const [itemDetailMap, setItemDetailMap] = useState<Record<string, AdminItemDetail | "missing">>({});
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Dialog states
  const [recordOpen, setRecordOpen] = useState(Boolean(initialRecordItemId));
  const [recordNowIso, setRecordNowIso] = useState(nowIso);
  const [removeConfirmOpen, setRemoveConfirmOpen] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [mutating, startTransition] = useTransition();

  const activeItemId = activeTakedown?.itemId;
  useEffect(() => {
    if (!activeItemId) return;
    if (itemDetailMap[activeItemId] !== undefined) return;
    let cancelled = false;
    fetchAdminItemDetailAction(activeItemId).then((res) => {
      if (cancelled) return;
      setItemDetailMap((prev) => ({
        ...prev,
        [activeItemId]: res.ok ? res.data : "missing",
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [activeItemId, itemDetailMap]);

  const itemDetail =
    activeTakedown &&
    itemDetailMap[activeTakedown.itemId] &&
    itemDetailMap[activeTakedown.itemId] !== "missing"
      ? (itemDetailMap[activeTakedown.itemId] as AdminItemDetail)
      : null;

  function invalidateItem(itemId: string) {
    setItemDetailMap((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
  }

  function handleRecordSubmit(body: TakedownCreateRequest) {
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await createAdminTakedownAction(body);
      if (res.ok) {
        setRecordOpen(false);
        setSelectedId(res.data.id);
        showToast(`บันทึกคำขอ ${res.data.code} แล้ว`);
        if (activeTab !== "PENDING") {
          router.push("/admin/takedowns?status=PENDING");
        } else {
          router.refresh();
        }
        return;
      }
      if (res.code === "VALIDATION_FAILED" && res.details?.field === "reference") {
        setDialogError(adminErrorCopy("VALIDATION_FAILED", "takedown_reference"));
        return;
      }
      setDialogError(adminErrorCopy(res.code, "takedown"));
    });
  }

  function handleRemoveDecision() {
    if (!activeTakedown) return;
    const td = activeTakedown;
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await decideAdminTakedownAction(td.id, td.itemId, { decision: "REMOVE" });
      if (res.ok) {
        setRemoveConfirmOpen(false);
        invalidateItem(td.itemId);
        showToast(`ลบประกาศตามคำขอ ${td.code} แล้ว`);
        router.refresh();
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRemoveConfirmOpen(false);
        invalidateItem(td.itemId);
        setBannerError(adminErrorCopy(res.code, "takedown"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, "takedown"));
    });
  }

  function handleRejectDecision(rejectReason: TakedownRejectReason) {
    if (!activeTakedown) return;
    const td = activeTakedown;
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await decideAdminTakedownAction(td.id, td.itemId, {
        decision: "REJECT",
        rejectReason,
      });
      if (res.ok) {
        setRejectOpen(false);
        showToast(`ปฏิเสธคำขอ ${td.code} แล้ว`);
        router.refresh();
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRejectOpen(false);
        setBannerError(adminErrorCopy(res.code, "takedown"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, "takedown"));
    });
  }

  function handleHoldSubmit(body: AdminLegalHoldRequest) {
    if (!activeTakedown) return;
    const targetItemId = activeTakedown.itemId;
    const isEnded =
      itemDetail !== null &&
      itemDetail.status !== "ACTIVE" &&
      itemDetail.status !== "UNDER_REVIEW";
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await setAdminLegalHoldAction(targetItemId, body);
      if (res.ok) {
        setHoldOpen(false);
        setReleaseOpen(false);
        invalidateItem(targetItemId);
        showToast(
          body.hold
            ? "ระงับประกาศแล้ว"
            : isEnded
              ? "ปลดการระงับแล้ว กำลังลบรูปภาพ"
              : "ปลดการระงับแล้ว",
        );
        router.refresh();
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setHoldOpen(false);
        setReleaseOpen(false);
        invalidateItem(targetItemId);
        setBannerError(adminErrorCopy(res.code, body.hold ? "legal_hold" : "release_hold"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, body.hold ? "legal_hold" : "release_hold"));
    });
  }

  return (
    <div>
      <AdminPageHeader
        title="คำขอลบเนื้อหา"
        subtitle="ทะเบียนคำขอตามขั้นตอนแจ้งเตือนและลบ ต้นฉบับคำขออยู่ในกล่องอีเมลของทีม ไม่เก็บในระบบ"
        actions={
          <>
            <Link
              href="/admin/takedowns?status=PENDING"
              className={chipClasses(activeTab === "PENDING")}
            >
              รอดำเนินการ ({pendingCount})
            </Link>
            <Link
              href="/admin/takedowns?status=DECIDED"
              className={chipClasses(activeTab === "DECIDED")}
            >
              ตัดสินแล้ว
            </Link>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setDialogError(null);
                setRecordNowIso(new Date().toISOString());
                setRecordOpen(true);
              }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>บันทึกคำขอ</span>
            </Button>
          </>
        }
      />

      {bannerError ? (
        <div className="mb-4">
          <AdminInfoNotice tone="warning">{bannerError}</AdminInfoNotice>
        </div>
      ) : null}

      {takedowns.length === 0 ? (
        <AdminDetailEmpty
          message={
            activeTab === "PENDING"
              ? "ไม่มีคำขอลบเนื้อหาที่รอดำเนินการ"
              : "ยังไม่มีคำขอลบเนื้อหาที่ตัดสินแล้ว"
          }
        />
      ) : (
        <AdminSplitLayout
          list={
            <div className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
              {takedowns.map((td) => {
                const selected = activeTakedown?.id === td.id;
                return (
                  <button
                    key={td.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(td.id);
                      setBannerError(null);
                    }}
                    className={[
                      "flex w-full items-center gap-3 p-3.5 text-left transition-colors cursor-pointer",
                      selected ? "bg-primary-soft/70" : "hover:bg-surface-muted/60",
                    ].join(" ")}
                  >
                    <div
                      className={[
                        "flex h-12 w-12 shrink-0 items-center justify-center rounded-[10px]",
                        td.status === "PENDING"
                          ? "bg-warning-soft text-warning"
                          : td.status === "REMOVED"
                            ? "bg-danger-soft text-danger"
                            : "bg-surface-muted text-text-muted",
                      ].join(" ")}
                    >
                      <FileText className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] leading-[22px] font-medium text-text">
                        {td.code} · {TAKEDOWN_GROUND_LABELS[td.grounds]}
                      </p>
                      <p className="mt-0.5 truncate text-[13px] leading-[18px] text-text-muted">
                        {TAKEDOWN_REQUESTER_LABELS[td.requester]} · ได้รับ{" "}
                        {formatThaiShortDate(td.receivedAt)} ·{" "}
                        {TAKEDOWN_CHANNEL_LABELS[td.channel]}
                      </p>
                    </div>
                    <AdminTakedownStatusBadge status={td.status} />
                  </button>
                );
              })}
            </div>
          }
          detail={
            activeTakedown ? (
              <section className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5">
                <div className="flex items-start gap-4">
                  <ListingImage
                    baseUrl={itemDetail?.coverImageBaseUrl ?? ""}
                    alt={activeTakedown.itemTitle}
                    sizes="112px"
                    className="h-28 w-28 shrink-0 rounded-[14px]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <AdminTakedownStatusBadge status={activeTakedown.status} />
                      {itemDetail ? (
                        <>
                          <AdminItemStatusBadge
                            phase={itemDetail.phase}
                            status={itemDetail.status}
                          />
                          {itemDetail.legalHold ? (
                            <Badge tone="blue">ระงับไว้เป็นหลักฐาน</Badge>
                          ) : null}
                          <Badge tone="gray">
                            {meta.categories.find((c) => c.id === itemDetail.categoryId)?.nameTh ??
                              "หมวดหมู่"}
                          </Badge>
                        </>
                      ) : null}
                    </div>
                    <h2 className="mt-2 wrap-anywhere text-[20px] leading-[28px] font-semibold text-text">
                      {itemDetail?.title ?? activeTakedown.itemTitle}
                    </h2>
                    {itemDetail ? (
                      <>
                        <p className="mt-0.5 text-[18px] leading-[26px] font-bold text-primary">
                          {formatPriceThb(itemDetail.priceThb)}
                        </p>
                        <p className="mt-1 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
                          ผู้ขาย{" "}
                          {itemDetail.sellerName ??
                            `ผู้ใช้ ${shortHexId(itemDetail.sellerId)}`}{" "}
                          · ลงประกาศ {formatThaiShortDate(itemDetail.publishedAt)}
                        </p>
                      </>
                    ) : (
                      <p className="mt-1 text-[13px] text-text-muted">
                        ประกาศ {shortHexId(activeTakedown.itemId)}
                      </p>
                    )}
                  </div>
                </div>

                <hr className="border-border" />

                <div className="flex flex-col gap-2.5">
                  <h3 className="text-[17px] leading-[24px] font-semibold text-text">
                    คำขอ {activeTakedown.code}
                  </h3>

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">เหตุ</Badge>}
                    primary={TAKEDOWN_GROUND_LABELS[activeTakedown.grounds]}
                    secondary="ตามที่ผู้ยื่นระบุ"
                  />

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">ผู้ยื่น</Badge>}
                    primary={`${TAKEDOWN_REQUESTER_LABELS[activeTakedown.requester]} · ${TAKEDOWN_CHANNEL_LABELS[activeTakedown.channel]} · ได้รับ ${formatThaiShortDateTime(activeTakedown.receivedAt)}`}
                    secondary={`เลขอ้างอิง: ${activeTakedown.reference}`}
                  />

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">บันทึกโดย</Badge>}
                    primary={`ผู้ดูแล ${shortHexId(activeTakedown.recordedBy)} · ${formatThaiShortDateTime(activeTakedown.createdAt)}`}
                    secondary="TAKEDOWN_REQUEST_RECEIVED ใน access log"
                  />

                  {activeTakedown.status !== "PENDING" ? (
                    <AdminDetailRowCard
                      badge={<Badge tone="gray">ผลการตัดสิน</Badge>}
                      primary={
                        activeTakedown.status === "REMOVED"
                          ? "ลบประกาศตามคำขอ (LEGAL_TAKEDOWN)"
                          : `ปฏิเสธคำขอ${
                              activeTakedown.rejectReason
                                ? `: ${TAKEDOWN_REJECT_REASON_LABELS[activeTakedown.rejectReason]}`
                                : ""
                            }`
                      }
                      secondary={`${
                        activeTakedown.decidedBy
                          ? `ผู้ดูแล ${shortHexId(activeTakedown.decidedBy)} · `
                          : ""
                      }${
                        activeTakedown.decidedAt
                          ? formatThaiShortDateTime(activeTakedown.decidedAt)
                          : ""
                      }`}
                    />
                  ) : null}
                </div>

                {activeTakedown.status === "PENDING" ? (
                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    <Button
                      variant="danger"
                      size="lg"
                      disabled={mutating}
                      onClick={() => {
                        setDialogError(null);
                        setRemoveConfirmOpen(true);
                      }}
                    >
                      ลบประกาศตามคำขอ
                    </Button>
                    <Button
                      variant="secondary"
                      size="lg"
                      disabled={mutating}
                      onClick={() => {
                        setDialogError(null);
                        setRejectOpen(true);
                      }}
                    >
                      ปฏิเสธคำขอ
                    </Button>
                    {itemDetail ? (
                      itemDetail.legalHold ? (
                        <Button
                          variant="secondary"
                          size="lg"
                          disabled={mutating}
                          onClick={() => {
                            setDialogError(null);
                            setReleaseOpen(true);
                          }}
                        >
                          ปลดการระงับ
                        </Button>
                      ) : (
                        <Button
                          variant="secondary"
                          size="lg"
                          disabled={mutating}
                          onClick={() => {
                            setDialogError(null);
                            setHoldOpen(true);
                          }}
                        >
                          ระงับไว้เป็นหลักฐาน
                        </Button>
                      )
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                  {itemDetail ? (
                    <Link
                      href={`/admin/items?q=${encodeURIComponent(itemDetail.id)}&item=${encodeURIComponent(itemDetail.id)}`}
                      className={buttonClasses({ variant: "ghost", size: "sm" })}
                    >
                      <span>ดูข้อมูลประกาศ</span>
                    </Link>
                  ) : null}
                  <Link
                    href={`/admin/logs?targetId=${encodeURIComponent(activeTakedown.id)}`}
                    className={buttonClasses({ variant: "ghost", size: "sm" })}
                  >
                    <FileSearch className="h-4 w-4" aria-hidden="true" />
                    <span>ดูบันทึกการใช้งาน</span>
                  </Link>
                </div>

                <AdminAuditFooterNote />
              </section>
            ) : (
              <AdminDetailEmpty />
            )
          }
        />
      )}

      <RecordTakedownDialog
        open={recordOpen}
        onClose={() => setRecordOpen(false)}
        initialItemInput={initialRecordItemId}
        defaultReceivedAtIso={recordNowIso}
        loading={mutating}
        error={dialogError}
        onSubmit={handleRecordSubmit}
      />

      <ConfirmDialog
        open={removeConfirmOpen}
        onClose={() => {
          if (!mutating) setRemoveConfirmOpen(false);
        }}
        onConfirm={handleRemoveDecision}
        title={
          activeTakedown
            ? `ลบประกาศตามคำขอ ${activeTakedown.code}?`
            : "ลบประกาศตามคำขอ?"
        }
        description={
          <div className="flex flex-col gap-2">
            <p>
              ประกาศ “{activeTakedown?.itemTitle}” จะถูกลบด้วยเหตุผลคำขอลบเนื้อหาตามกฎหมาย{" "}
              {itemDetail?.legalHold
                ? "(รูปภาพและช่องทางติดต่อยังเก็บไว้ระหว่างระงับ)"
                : "รูปภาพถูกลบถาวร และช่องทางติดต่อถูกล้าง"}
            </p>
            {dialogError ? <p className="font-medium text-danger">{dialogError}</p> : null}
          </div>
        }
        confirmLabel="ลบประกาศตามคำขอ"
        variant="danger"
        loading={mutating}
      />

      <RejectTakedownDialog
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        code={activeTakedown?.code ?? null}
        loading={mutating}
        error={dialogError}
        onSubmit={handleRejectDecision}
      />

      <AdminLegalHoldDialog
        open={holdOpen}
        onClose={() => setHoldOpen(false)}
        defaultReason="TAKEDOWN_REVIEW"
        item={
          itemDetail
            ? {
                id: itemDetail.id,
                title: itemDetail.title,
                priceThb: itemDetail.priceThb,
                sellerName: itemDetail.sellerName,
                coverImageBaseUrl: itemDetail.coverImageBaseUrl,
                reportCount: itemDetail.openReportCount,
              }
            : null
        }
        loading={mutating}
        error={dialogError}
        onSubmit={handleHoldSubmit}
      />

      <AdminReleaseHoldDialog
        open={releaseOpen}
        onClose={() => setReleaseOpen(false)}
        item={
          itemDetail
            ? {
                id: itemDetail.id,
                title: itemDetail.title,
                priceThb: itemDetail.priceThb,
                coverImageBaseUrl: itemDetail.coverImageBaseUrl,
                legalHoldSince: itemDetail.legalHoldSince,
                isEnded:
                  itemDetail.status !== "ACTIVE" && itemDetail.status !== "UNDER_REVIEW",
              }
            : null
        }
        loading={mutating}
        error={dialogError}
        onSubmit={handleHoldSubmit}
      />
    </div>
  );
}
