"use client";

import type {
  AdminBanRequest,
  AdminDecidedReportItem,
  AdminItemDetail,
  AdminLegalHoldRequest,
  AdminOpenReportGroup,
  AdminUserDetail,
  MetaResponse,
  ReportReason,
} from "@chula-marketplace/shared";
import { LIMITS } from "@chula-marketplace/shared";
import { BadgeCheck, ExternalLink, FileSearch, User } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  banAdminUserAction,
  fetchAdminItemDetailAction,
  fetchAdminUserDetailAction,
  removeAdminItemAction,
  restoreAdminItemAction,
  setAdminLegalHoldAction,
} from "@/app/admin/actions";
import {
  AdminAuditFooterNote,
  AdminItemStatusBadge,
  AdminReportReasonBadge,
} from "@/components/admin/admin-badges";
import {
  AdminBanUserDialog,
  AdminLegalHoldDialog,
  AdminReleaseHoldDialog,
  AdminRemoveDialog,
} from "@/components/admin/admin-dialogs";
import {
  AdminDetailEmpty,
  AdminDetailRowCard,
  AdminInfoNotice,
  AdminPageHeader,
  AdminSplitLayout,
} from "@/components/admin/admin-primitives";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { chipClasses } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ui/listing-image";
import { useToast } from "@/components/ui/toast";
import {
  ADMIN_REMOVAL_REASON_LABELS,
  ADMIN_REPORT_REASON_LABELS,
  ADMIN_REPORT_REASON_SHORT,
  adminErrorCopy,
  shortHexId,
} from "@/lib/copy/admin";
import {
  accountAgeDaysFromIso,
  formatAccountAgeDaysThai,
  formatPriceThb,
  formatRelativeThaiTime,
  formatThaiShortDate,
  formatThaiShortDateTime,
  formatTimeRemainingThai,
} from "@/lib/format";

interface DecidedGroup {
  itemId: string;
  itemTitle: string;
  status: "UPHELD" | "DISMISSED";
  primaryReason: ReportReason;
  resolvedBy: string | null;
  resolvedAt: string | null;
  reports: AdminDecidedReportItem[];
}

function groupDecidedReports(items: readonly AdminDecidedReportItem[]): DecidedGroup[] {
  const map = new Map<string, DecidedGroup>();
  for (const r of items) {
    const existing = map.get(r.itemId);
    if (existing) {
      existing.reports.push(r);
      continue;
    }
    map.set(r.itemId, {
      itemId: r.itemId,
      itemTitle: r.itemTitle,
      status: r.status,
      primaryReason: r.reason,
      resolvedBy: r.resolvedBy,
      resolvedAt: r.resolvedAt,
      reports: [r],
    });
  }
  return Array.from(map.values());
}

export function AdminReportsClient({
  currentAdminId,
  activeTab,
  openGroups,
  decidedReports,
  meta,
  initialItemId,
  nowIso,
}: {
  currentAdminId?: string;
  activeTab: "OPEN" | "DECIDED";
  openGroups: AdminOpenReportGroup[];
  decidedReports: AdminDecidedReportItem[];
  meta: MetaResponse;
  initialItemId?: string;
  nowIso: string;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const nowDate = useMemo(() => new Date(nowIso), [nowIso]);

  const decidedGroups = useMemo(() => groupDecidedReports(decidedReports), [decidedReports]);

  const [selectedOpenId, setSelectedOpenId] = useState<string | null>(
    () =>
      (initialItemId && openGroups.some((g) => g.itemId === initialItemId)
        ? initialItemId
        : openGroups[0]?.itemId) ?? null,
  );
  const [selectedDecidedId, setSelectedDecidedId] = useState<string | null>(
    () =>
      (initialItemId && decidedGroups.some((g) => g.itemId === initialItemId)
        ? initialItemId
        : decidedGroups[0]?.itemId) ?? null,
  );

  const activeOpen = useMemo(
    () => openGroups.find((g) => g.itemId === selectedOpenId) ?? openGroups[0] ?? null,
    [openGroups, selectedOpenId],
  );
  const activeDecided = useMemo(
    () => decidedGroups.find((g) => g.itemId === selectedDecidedId) ?? decidedGroups[0] ?? null,
    [decidedGroups, selectedDecidedId],
  );

  const [itemDetailMap, setItemDetailMap] = useState<Record<string, AdminItemDetail | "missing">>({});
  const [userDetailMap, setUserDetailMap] = useState<Record<string, AdminUserDetail | "missing">>({});
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Dialog states
  const [restoreTarget, setRestoreTarget] = useState<AdminOpenReportGroup | null>(null);
  const [removeTarget, setRemoveTarget] = useState<AdminOpenReportGroup | null>(null);
  const [banTarget, setBanTarget] = useState<AdminOpenReportGroup | null>(null);
  const [holdTarget, setHoldTarget] = useState<AdminOpenReportGroup | null>(null);
  const [releaseTarget, setReleaseTarget] = useState<AdminOpenReportGroup | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [mutating, startTransition] = useTransition();

  const currentItemId = activeTab === "OPEN" ? activeOpen?.itemId : activeDecided?.itemId;
  const currentSellerId = activeTab === "OPEN" ? activeOpen?.sellerId : undefined;

  useEffect(() => {
    if (!currentItemId) return;
    if (itemDetailMap[currentItemId] !== undefined) return;
    let cancelled = false;
    fetchAdminItemDetailAction(currentItemId).then((res) => {
      if (cancelled) return;
      setItemDetailMap((prev) => ({
        ...prev,
        [currentItemId]: res.ok ? res.data : "missing",
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [currentItemId, itemDetailMap]);

  useEffect(() => {
    if (!currentSellerId) return;
    if (userDetailMap[currentSellerId] !== undefined) return;
    let cancelled = false;
    fetchAdminUserDetailAction(currentSellerId).then((res) => {
      if (cancelled) return;
      setUserDetailMap((prev) => ({
        ...prev,
        [currentSellerId]: res.ok ? res.data : "missing",
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [currentSellerId, userDetailMap]);

  function invalidateCachedItem(itemId: string, sellerId?: string) {
    setItemDetailMap((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    if (sellerId) {
      setUserDetailMap((prev) => {
        const next = { ...prev };
        delete next[sellerId];
        return next;
      });
    }
  }

  function handleRestoreConfirm() {
    if (!restoreTarget) return;
    const target = restoreTarget;
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await restoreAdminItemAction(target.itemId);
      if (res.ok) {
        setRestoreTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        showToast("คืนสถานะประกาศแล้ว");
        router.refresh();
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRestoreTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        setBannerError(adminErrorCopy(res.code, "report_decision"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, "report_decision"));
    });
  }

  function handleRemoveSubmit(payload: {
    reason: ReportReason;
    banSeller: boolean;
    legalHold: boolean;
  }) {
    if (!removeTarget) return;
    const target = removeTarget;
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await removeAdminItemAction({
        itemId: target.itemId,
        sellerId: target.sellerId,
        reason: payload.reason,
        banSeller: payload.banSeller,
        legalHold: payload.legalHold,
        alreadyHeld: target.legalHold,
      });
      if (res.ok) {
        setRemoveTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        showToast(
          payload.banSeller
            ? `แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`
            : "ลบประกาศแล้ว",
        );
        router.refresh();
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRemoveTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        setBannerError(adminErrorCopy(res.code, payload.banSeller ? "user" : "report_decision"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, res.code === "FORBIDDEN" ? "user" : "report_decision"));
    });
  }

  function handleBanSubmit(body: AdminBanRequest) {
    if (!banTarget) return;
    const target = banTarget;
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await banAdminUserAction(target.sellerId, body);
      if (res.ok) {
        setBanTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        showToast(`แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`);
        router.refresh();
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setBanTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        setBannerError(adminErrorCopy(res.code, "user"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, "user"));
    });
  }

  function handleHoldSubmit(body: AdminLegalHoldRequest) {
    const target = body.hold ? holdTarget : releaseTarget;
    if (!target) return;
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await setAdminLegalHoldAction(target.itemId, body);
      if (res.ok) {
        setHoldTarget(null);
        setReleaseTarget(null);
        invalidateCachedItem(target.itemId);
        showToast(body.hold ? "ระงับประกาศแล้ว" : "ปลดการระงับแล้ว");
        router.refresh();
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setHoldTarget(null);
        setReleaseTarget(null);
        invalidateCachedItem(target.itemId);
        setBannerError(adminErrorCopy(res.code, body.hold ? "legal_hold" : "release_hold"));
        router.refresh();
        return;
      }
      setDialogError(adminErrorCopy(res.code, body.hold ? "legal_hold" : "release_hold"));
    });
  }

  const openDetail =
    activeOpen && itemDetailMap[activeOpen.itemId] && itemDetailMap[activeOpen.itemId] !== "missing"
      ? (itemDetailMap[activeOpen.itemId] as AdminItemDetail)
      : null;
  const openSeller =
    activeOpen &&
    userDetailMap[activeOpen.sellerId] &&
    userDetailMap[activeOpen.sellerId] !== "missing"
      ? (userDetailMap[activeOpen.sellerId] as AdminUserDetail)
      : null;
  const isSellerAdmin = activeOpen
    ? activeOpen.sellerId === currentAdminId || openSeller?.user.role === "ADMIN"
    : false;

  const decidedDetail =
    activeDecided &&
    itemDetailMap[activeDecided.itemId] &&
    itemDetailMap[activeDecided.itemId] !== "missing"
      ? (itemDetailMap[activeDecided.itemId] as AdminItemDetail)
      : null;

  return (
    <div>
      <AdminPageHeader
        title="รายงานที่รอตรวจ"
        subtitle={
          activeTab === "OPEN"
            ? `ประกาศที่ถูกซ่อนอัตโนมัติ (รายงานจากผู้ใช้ที่เข้าเกณฑ์ ${LIMITS.reportsToAutoHide} คน) จะแสดงก่อน`
            : `รายงานที่ตัดสินแล้วใน ${LIMITS.endedRetentionDays} วันที่ผ่านมา พร้อมผลและผู้ดูแลที่ตัดสิน`
        }
        actions={
          <>
            <Link
              href="/admin/reports?status=OPEN"
              className={chipClasses(activeTab === "OPEN")}
            >
              รอตรวจ ({openGroups.length})
            </Link>
            <Link
              href="/admin/reports?status=DECIDED"
              className={chipClasses(activeTab === "DECIDED")}
            >
              ตัดสินแล้ว
            </Link>
          </>
        }
      />

      {bannerError ? (
        <div className="mb-4">
          <AdminInfoNotice tone="warning">{bannerError}</AdminInfoNotice>
        </div>
      ) : null}

      {activeTab === "OPEN" ? (
        openGroups.length === 0 ? (
          <AdminDetailEmpty message="ไม่มีรายงานที่รอตรวจสอบในขณะนี้" />
        ) : (
          <AdminSplitLayout
            list={
              <div className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
                {openGroups.map((group) => {
                  const selected = activeOpen?.itemId === group.itemId;
                  return (
                    <button
                      key={group.itemId}
                      type="button"
                      onClick={() => {
                        setSelectedOpenId(group.itemId);
                        setBannerError(null);
                      }}
                      className={[
                        "flex w-full items-center gap-3 p-3.5 text-left transition-colors cursor-pointer",
                        selected ? "bg-primary-soft/70" : "hover:bg-surface-muted/60",
                      ].join(" ")}
                    >
                      <ListingImage
                        baseUrl={group.coverImageBaseUrl}
                        alt={group.title}
                        sizes="48px"
                        className="h-12 w-12 shrink-0 rounded-[10px]"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[15px] leading-[22px] font-medium text-text">
                          {group.title}
                        </p>
                        <p className="mt-0.5 truncate text-[13px] leading-[18px] text-text-muted">
                          {group.sellerName ?? `ผู้ใช้ ${shortHexId(group.sellerId)}`} ·{" "}
                          {formatPriceThb(group.priceThb)}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1">
                        <Badge tone="red">{group.openReportCount} รายงาน</Badge>
                        {group.phase === "UNDER_REVIEW" ? (
                          <Badge tone="amber">ซ่อนอัตโนมัติ</Badge>
                        ) : (
                          <Badge tone="green">แสดงอยู่</Badge>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            }
            detail={
              activeOpen ? (
                <section className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5">
                  <div className="flex items-start gap-4">
                    <ListingImage
                      baseUrl={activeOpen.coverImageBaseUrl}
                      alt={activeOpen.title}
                      sizes="112px"
                      className="h-28 w-28 shrink-0 rounded-[14px]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeOpen.phase === "UNDER_REVIEW" ? (
                          <Badge tone="amber">ซ่อนอัตโนมัติ</Badge>
                        ) : (
                          <AdminItemStatusBadge
                            phase={activeOpen.phase}
                            status={activeOpen.status}
                          />
                        )}
                        {activeOpen.legalHold ? <Badge tone="blue">ระงับไว้เป็นหลักฐาน</Badge> : null}
                        {openDetail ? (
                          <>
                            <Badge tone="gray">
                              {meta.categories.find((c) => c.id === openDetail.categoryId)?.nameTh ??
                                "หมวดหมู่"}
                            </Badge>
                            {openDetail.dormBuildingId ? (
                              <Badge tone="blue">
                                {meta.dormBuildings.find((d) => d.id === openDetail.dormBuildingId)
                                  ?.nameTh ?? ""}
                              </Badge>
                            ) : null}
                          </>
                        ) : null}
                      </div>

                      <h2 className="mt-2 wrap-anywhere text-[20px] leading-[28px] font-semibold text-text">
                        {activeOpen.title}
                      </h2>
                      <p className="mt-0.5 text-[18px] leading-[26px] font-bold text-primary">
                        {formatPriceThb(activeOpen.priceThb)}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
                        <span>
                          ผู้ขาย{" "}
                          {activeOpen.sellerName ?? `ผู้ใช้ ${shortHexId(activeOpen.sellerId)}`}
                        </span>
                        {openSeller?.user.isChulaVerified ? (
                          <span className="inline-flex items-center gap-1 text-primary font-medium">
                            · <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            นิสิตจุฬาฯ ยืนยันแล้ว
                          </span>
                        ) : null}
                        {openSeller ? (
                          <span>
                            ·{" "}
                            {formatAccountAgeDaysThai(
                              accountAgeDaysFromIso(openSeller.user.createdAt, nowDate),
                            )}
                          </span>
                        ) : null}
                        {openDetail ? (
                          <span>· หมดอายุ ({formatTimeRemainingThai(openDetail.expiresAt, nowDate)})</span>
                        ) : null}
                      </p>
                    </div>
                  </div>

                  {openDetail?.description ? (
                    <p className="rounded-[12px] bg-bg px-3.5 py-2.5 wrap-anywhere text-[14px] leading-[22px] text-text-muted whitespace-pre-line line-clamp-4">
                      {openDetail.description}
                    </p>
                  ) : null}

                  <hr className="border-border" />

                  <div className="flex flex-col gap-2.5">
                    <h3 className="text-[17px] leading-[24px] font-semibold text-text">
                      รายงาน ({activeOpen.reports.length})
                    </h3>
                    {activeOpen.reports.map((rep) => (
                      <AdminDetailRowCard
                        key={rep.id}
                        badge={<AdminReportReasonBadge reason={rep.reason} />}
                        primary={rep.details || "ไม่มีรายละเอียดเพิ่มเติม"}
                        secondary={
                          <>
                            {rep.reporterVerified
                              ? "ผู้รายงานยืนยันแล้ว"
                              : formatAccountAgeDaysThai(rep.reporterAccountAgeDays)}
                            {!rep.countsTowardAutoHide ? " · ไม่นับรวมซ่อนอัตโนมัติ" : ""} ·{" "}
                            {formatRelativeThaiTime(rep.createdAt, nowDate)}
                          </>
                        }
                      />
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 pt-1">
                    {activeOpen.phase === "UNDER_REVIEW" ? (
                      <Button
                        variant="secondary"
                        size="lg"
                        disabled={mutating}
                        onClick={() => {
                          setDialogError(null);
                          setRestoreTarget(activeOpen);
                        }}
                      >
                        คืนสถานะประกาศ
                      </Button>
                    ) : null}
                    <Button
                      variant="danger"
                      size="lg"
                      disabled={mutating}
                      onClick={() => {
                        setDialogError(null);
                        setRemoveTarget(activeOpen);
                      }}
                    >
                      ลบประกาศ
                    </Button>
                    {!isSellerAdmin ? (
                      <Button
                        variant="secondary"
                        size="lg"
                        disabled={mutating}
                        onClick={() => {
                          setDialogError(null);
                          setBanTarget(activeOpen);
                        }}
                      >
                        แบนผู้ขาย
                      </Button>
                    ) : null}
                    {activeOpen.legalHold ? (
                      <Button
                        variant="secondary"
                        size="lg"
                        disabled={mutating}
                        onClick={() => {
                          setDialogError(null);
                          setReleaseTarget(activeOpen);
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
                          setHoldTarget(activeOpen);
                        }}
                      >
                        ระงับไว้เป็นหลักฐาน
                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                    <Link
                      href={`/admin/users?q=${encodeURIComponent(activeOpen.sellerId)}&user=${encodeURIComponent(activeOpen.sellerId)}`}
                      className={buttonClasses({ variant: "ghost", size: "sm" })}
                    >
                      <User className="h-4 w-4" aria-hidden="true" />
                      <span>ดูผู้ขาย</span>
                    </Link>
                    <Link
                      href={`/admin/logs?targetId=${encodeURIComponent(activeOpen.itemId)}`}
                      className={buttonClasses({ variant: "ghost", size: "sm" })}
                    >
                      <FileSearch className="h-4 w-4" aria-hidden="true" />
                      <span>ดูบันทึกการใช้งาน</span>
                    </Link>
                    {activeOpen.phase === "LIVE" ? (
                      <Link
                        href={`/items/${activeOpen.itemId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClasses({ variant: "ghost", size: "sm" })}
                      >
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                        <span>เปิดหน้าประกาศ</span>
                      </Link>
                    ) : null}
                  </div>

                  <AdminAuditFooterNote />
                </section>
              ) : (
                <AdminDetailEmpty />
              )
            }
          />
        )
      ) : decidedGroups.length === 0 ? (
        <AdminDetailEmpty
          message={`ยังไม่มีรายงานที่ตัดสินแล้วใน ${LIMITS.endedRetentionDays} วันที่ผ่านมา`}
        />
      ) : (
        <AdminSplitLayout
          list={
            <div className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
              {decidedGroups.map((group) => {
                const selected = activeDecided?.itemId === group.itemId;
                return (
                  <button
                    key={group.itemId}
                    type="button"
                    onClick={() => {
                      setSelectedDecidedId(group.itemId);
                      setBannerError(null);
                    }}
                    className={[
                      "flex w-full items-center gap-3 p-3.5 text-left transition-colors cursor-pointer",
                      selected ? "bg-primary-soft/70" : "hover:bg-surface-muted/60",
                    ].join(" ")}
                  >
                    <ListingImage
                      baseUrl=""
                      alt={group.itemTitle}
                      sizes="48px"
                      className="h-12 w-12 shrink-0 rounded-[10px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] leading-[22px] font-medium text-text">
                        {group.itemTitle}
                      </p>
                      <p className="mt-0.5 truncate text-[13px] leading-[18px] text-text-muted">
                        {group.reports.length} รายงาน
                        {group.resolvedBy ? ` · ผู้ดูแล ${shortHexId(group.resolvedBy)}` : ""}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      {group.status === "UPHELD" ? (
                        <Badge tone="red">
                          ลบ · {ADMIN_REPORT_REASON_SHORT[group.primaryReason]}
                        </Badge>
                      ) : (
                        <Badge tone="green">คืนสถานะ</Badge>
                      )}
                      {group.resolvedAt ? (
                        <Badge tone="gray">{formatThaiShortDate(group.resolvedAt)}</Badge>
                      ) : null}
                    </div>
                  </button>
                );
              })}
            </div>
          }
          detail={
            activeDecided ? (
              <section className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5">
                <div className="flex items-start gap-4">
                  <ListingImage
                    baseUrl={decidedDetail?.coverImageBaseUrl ?? ""}
                    alt={activeDecided.itemTitle}
                    sizes="112px"
                    className="h-28 w-28 shrink-0 rounded-[14px]"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {decidedDetail ? (
                        <AdminItemStatusBadge
                          phase={decidedDetail.phase}
                          status={decidedDetail.status}
                        />
                      ) : activeDecided.status === "UPHELD" ? (
                        <Badge tone="red">ลบโดยผู้ดูแล</Badge>
                      ) : (
                        <Badge tone="green">คืนสถานะ</Badge>
                      )}
                      {decidedDetail ? (
                        <>
                          <Badge tone="gray">
                            {meta.categories.find((c) => c.id === decidedDetail.categoryId)
                              ?.nameTh ?? "หมวดหมู่"}
                          </Badge>
                          {decidedDetail.dormBuildingId ? (
                            <Badge tone="blue">
                              {meta.dormBuildings.find((d) => d.id === decidedDetail.dormBuildingId)
                                ?.nameTh ?? ""}
                            </Badge>
                          ) : null}
                        </>
                      ) : null}
                    </div>
                    <h2 className="mt-2 wrap-anywhere text-[20px] leading-[28px] font-semibold text-text">
                      {decidedDetail?.title ?? activeDecided.itemTitle}
                    </h2>
                    {decidedDetail ? (
                      <>
                        <p className="mt-0.5 text-[18px] leading-[26px] font-bold text-primary">
                          {formatPriceThb(decidedDetail.priceThb)}
                        </p>
                        <p className="mt-1 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
                          ผู้ขาย{" "}
                          {decidedDetail.sellerName ??
                            `ผู้ใช้ ${shortHexId(decidedDetail.sellerId)}`}
                          {decidedDetail.endedAt
                            ? ` · สิ้นสุด ${formatThaiShortDate(decidedDetail.endedAt)}`
                            : ""}
                          {!decidedDetail.legalHold && decidedDetail.endedAt
                            ? " · รูปภาพถูกลบแล้ว"
                            : ""}
                        </p>
                      </>
                    ) : null}
                  </div>
                </div>

                <hr className="border-border" />

                <AdminInfoNotice tone="info">
                  {activeDecided.status === "UPHELD" ? "ลบ" : "คืนสถานะ"}
                  {activeDecided.resolvedBy
                    ? `โดยผู้ดูแล ${shortHexId(activeDecided.resolvedBy)}`
                    : ""}
                  {activeDecided.resolvedAt
                    ? ` · ${formatThaiShortDateTime(activeDecided.resolvedAt)}`
                    : ""}
                  {decidedDetail?.removalReason
                    ? ` · เหตุผลที่ผู้ขายเห็น: ${ADMIN_REMOVAL_REASON_LABELS[decidedDetail.removalReason]}`
                    : activeDecided.status === "UPHELD"
                      ? ` · เหตุผล: ${ADMIN_REPORT_REASON_LABELS[activeDecided.primaryReason]}`
                      : ""}
                </AdminInfoNotice>

                <div className="flex flex-col gap-2.5">
                  <h3 className="text-[17px] leading-[24px] font-semibold text-text">
                    รายงาน ({activeDecided.reports.length}) ·{" "}
                    {activeDecided.status === "UPHELD" ? "ยืนยันการละเมิด" : "ไม่พบการละเมิด"}
                  </h3>
                  {activeDecided.reports.map((rep) => (
                    <AdminDetailRowCard
                      key={rep.id}
                      badge={<AdminReportReasonBadge reason={rep.reason} />}
                      primary={rep.details || "ไม่มีรายละเอียดเพิ่มเติม"}
                      secondary={`ส่งรายงาน ${formatThaiShortDate(rep.createdAt)}`}
                    />
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {decidedDetail ? (
                    <Link
                      href={`/admin/users?q=${encodeURIComponent(decidedDetail.sellerId)}&user=${encodeURIComponent(decidedDetail.sellerId)}`}
                      className={buttonClasses({ variant: "secondary", size: "lg" })}
                    >
                      ดูผู้ขาย
                    </Link>
                  ) : null}
                  <Link
                    href={`/admin/logs?targetId=${encodeURIComponent(activeDecided.itemId)}`}
                    className={buttonClasses({ variant: "ghost", size: "lg" })}
                  >
                    ดูบันทึกการใช้งาน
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

      {/* Restore confirmation (Figma 90:5552) */}
      <ConfirmDialog
        open={Boolean(restoreTarget)}
        onClose={() => {
          if (!mutating) setRestoreTarget(null);
        }}
        onConfirm={handleRestoreConfirm}
        title={restoreTarget ? `คืนสถานะ “${restoreTarget.title}”?` : "คืนสถานะประกาศ?"}
        description={
          <div className="flex flex-col gap-2">
            <p>
              รายงานที่เปิดอยู่ {restoreTarget?.openReportCount ?? 0} รายการจะถูกปิดว่าไม่พบการละเมิด
            </p>
            {dialogError ? <p className="text-danger font-medium">{dialogError}</p> : null}
          </div>
        }
        confirmLabel="คืนสถานะ"
        variant="primary"
        loading={mutating}
      />

      {/* Remove dialog (8.2) */}
      <AdminRemoveDialog
        open={Boolean(removeTarget)}
        onClose={() => setRemoveTarget(null)}
        item={removeTarget}
        allowBanSeller={
          removeTarget
            ? !(
                removeTarget.sellerId === currentAdminId ||
                (userDetailMap[removeTarget.sellerId] !== undefined &&
                  userDetailMap[removeTarget.sellerId] !== "missing" &&
                  (userDetailMap[removeTarget.sellerId] as AdminUserDetail).user.role === "ADMIN")
              )
            : true
        }
        loading={mutating}
        error={dialogError}
        onSubmit={handleRemoveSubmit}
      />

      {/* Ban user dialog (8.8) */}
      <AdminBanUserDialog
        open={Boolean(banTarget)}
        onClose={() => setBanTarget(null)}
        user={
          banTarget
            ? {
                id: banTarget.sellerId,
                name: banTarget.sellerName ?? `ผู้ใช้ ${shortHexId(banTarget.sellerId)}`,
                liveListings: openSeller?.user.liveListings ?? 1,
                upheldReports: openSeller?.user.upheldReports,
                accountAgeDays: openSeller
                  ? accountAgeDaysFromIso(openSeller.user.createdAt, nowDate)
                  : undefined,
              }
            : null
        }
        defaultReason={banTarget?.suggestedReason ?? "SCAM"}
        totalListingsCount={openSeller?.listings.length}
        loading={mutating}
        error={dialogError}
        onSubmit={handleBanSubmit}
      />

      {/* Legal hold dialog (8.5) */}
      <AdminLegalHoldDialog
        open={Boolean(holdTarget)}
        onClose={() => setHoldTarget(null)}
        item={
          holdTarget
            ? {
                id: holdTarget.itemId,
                title: holdTarget.title,
                priceThb: holdTarget.priceThb,
                sellerName: holdTarget.sellerName,
                coverImageBaseUrl: holdTarget.coverImageBaseUrl,
                reportCount: holdTarget.openReportCount,
              }
            : null
        }
        loading={mutating}
        error={dialogError}
        onSubmit={handleHoldSubmit}
      />

      {/* Release legal hold dialog (8.6) */}
      <AdminReleaseHoldDialog
        open={Boolean(releaseTarget)}
        onClose={() => setReleaseTarget(null)}
        item={
          releaseTarget
            ? {
                id: releaseTarget.itemId,
                title: releaseTarget.title,
                priceThb: releaseTarget.priceThb,
                coverImageBaseUrl: releaseTarget.coverImageBaseUrl,
                legalHoldSince: openDetail?.legalHoldSince ?? null,
                isEnded: false,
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
