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
import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  banAdminUserAction,
  fetchAdminUserDetailAction,
  removeAdminItemAction,
  restoreAdminItemAction,
  setAdminLegalHoldAction,
} from "@/app/admin/actions";
import { handleAdminAuthFailure } from "@/components/admin/admin-auth-redirect";
import { runSafeAction } from "@/lib/safe-action";
import { invalidateSearchSuggestions } from "@/lib/search-suggestions-client";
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
import {
  MAX_BACKGROUND_DETAILS,
  useAdminItemDetails,
} from "@/components/admin/use-admin-item-details";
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
  adminItemStateWithDate,
  formatAdminRelativeTime,
  shortHexId,
} from "@/lib/copy/admin";
import {
  accountAgeDaysFromIso,
  formatAccountAgeDaysThai,
  formatPriceThb,
  formatThaiShortDate,
  formatThaiShortDateTime,
  formatTimeUntilThai,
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

function sellerLabel(sellerName: string | null, sellerId: string): string {
  return sellerName ?? `ผู้ใช้ ${shortHexId(sellerId)}`;
}

function sellerProfileHref(sellerId: string): string {
  return `/admin/users?q=${encodeURIComponent(sellerId)}&user=${encodeURIComponent(sellerId)}`;
}

/** "ผู้รายงานยืนยันแล้ว" for Chula-verified reporters, otherwise the reporter's account age. */
function reporterLine(report: { reporterVerified: boolean; reporterAccountAgeDays: number }) {
  return report.reporterVerified
    ? "ผู้รายงานยืนยันแล้ว"
    : formatAccountAgeDaysThai(report.reporterAccountAgeDays);
}

function ListThumb({ baseUrl, alt }: { baseUrl: string; alt: string }) {
  return (
    <ListingImage baseUrl={baseUrl} alt={alt} sizes="48px" className="h-12 w-12 shrink-0 rounded-[8px]" />
  );
}

function HeroThumb({ baseUrl, alt }: { baseUrl: string; alt: string }) {
  return (
    <ListingImage
      baseUrl={baseUrl}
      alt={alt}
      sizes="112px"
      className="h-28 w-28 shrink-0 rounded-[12px]"
    />
  );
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
  const returnPath =
    activeTab === "DECIDED" ? "/admin/reports?status=DECIDED" : "/admin/reports";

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

  // Sync selection and clear transient UI state when navigating across /admin/reports query params.
  const routeKey = `${activeTab}:${initialItemId ?? ""}`;
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    setSelectedOpenId(
      (initialItemId && openGroups.some((g) => g.itemId === initialItemId)
        ? initialItemId
        : openGroups[0]?.itemId) ?? null,
    );
    setSelectedDecidedId(
      (initialItemId && decidedGroups.some((g) => g.itemId === initialItemId)
        ? initialItemId
        : decidedGroups[0]?.itemId) ?? null,
    );
    setBannerError(null);
    setDialogError(null);
    setRestoreTarget(null);
    setRemoveTarget(null);
    setBanTarget(null);
    setHoldTarget(null);
    setReleaseTarget(null);
  }

  const activeOpen = useMemo(
    () => openGroups.find((g) => g.itemId === selectedOpenId) ?? openGroups[0] ?? null,
    [openGroups, selectedOpenId],
  );
  const activeDecided = useMemo(
    () => decidedGroups.find((g) => g.itemId === selectedDecidedId) ?? decidedGroups[0] ?? null,
    [decidedGroups, selectedDecidedId],
  );

  const currentItemId = activeTab === "OPEN" ? activeOpen?.itemId : activeDecided?.itemId;

  // The decided list carries only the title, so the rows' cover, seller and price come from
  // each listing's admin detail. The selected listing is fetched first.
  const detailIds = useMemo(() => {
    const ids: string[] = currentItemId ? [currentItemId] : [];
    if (activeTab === "DECIDED") {
      ids.push(...decidedGroups.slice(0, MAX_BACKGROUND_DETAILS).map((g) => g.itemId));
    }
    return ids;
  }, [activeTab, currentItemId, decidedGroups]);
  const itemDetails = useAdminItemDetails(detailIds, (code) => {
    handleAdminAuthFailure(router, code, returnPath);
  });

  const openDetail = activeOpen ? itemDetails.get(activeOpen.itemId) : null;
  const decidedDetail: AdminItemDetail | null = activeDecided
    ? itemDetails.get(activeDecided.itemId)
    : null;

  const currentSellerId =
    activeTab === "OPEN" ? activeOpen?.sellerId : (decidedDetail?.sellerId ?? undefined);
  const needsSellerDetail = Boolean(
    currentSellerId && userDetailMap[currentSellerId] === undefined,
  );

  useEffect(() => {
    if (!needsSellerDetail || !currentSellerId) return;
    const sellerId = currentSellerId;
    let cancelled = false;
    void runSafeAction(() => fetchAdminUserDetailAction(sellerId)).then((res) => {
      if (cancelled) return;
      if (!res.ok && handleAdminAuthFailure(router, res.code, returnPath)) {
        return;
      }
      setUserDetailMap((prev) => ({
        ...prev,
        [sellerId]: res.ok ? res.data : "missing",
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [needsSellerDetail, currentSellerId, router, returnPath]);

  function sellerDetail(sellerId: string | null | undefined): AdminUserDetail | null {
    if (!sellerId) return null;
    const value = userDetailMap[sellerId];
    return value && value !== "missing" ? value : null;
  }

  function invalidateCachedItem(itemId: string, sellerId?: string) {
    itemDetails.invalidate(itemId);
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
      const res = await runSafeAction(() => restoreAdminItemAction(target.itemId));
      if (res.ok) {
        invalidateSearchSuggestions();
        setRestoreTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        showToast("คืนสถานะประกาศแล้ว");
        router.refresh();
        return;
      }
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setRestoreTarget(null);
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
      const res = await runSafeAction(() =>
        removeAdminItemAction({
          itemId: target.itemId,
          sellerId: target.sellerId,
          reason: payload.reason,
          banSeller: payload.banSeller,
          legalHold: payload.legalHold,
          alreadyHeld: target.legalHold,
        }),
      );
      if (res.ok) {
        invalidateSearchSuggestions();
        setRemoveTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        for (const removedId of res.data.removedItemIds) {
          if (removedId !== target.itemId) itemDetails.invalidate(removedId);
        }
        showToast(
          payload.banSeller
            ? `แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`
            : "ลบประกาศแล้ว",
        );
        router.refresh();
        return;
      }
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setRemoveTarget(null);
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
      const res = await runSafeAction(() => banAdminUserAction(target.sellerId, body));
      if (res.ok) {
        invalidateSearchSuggestions();
        setBanTarget(null);
        invalidateCachedItem(target.itemId, target.sellerId);
        for (const removedId of res.data.removedItemIds) {
          if (removedId !== target.itemId) itemDetails.invalidate(removedId);
        }
        showToast(`แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`);
        router.refresh();
        return;
      }
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setBanTarget(null);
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
      const res = await runSafeAction(() => setAdminLegalHoldAction(target.itemId, body));
      if (res.ok) {
        setHoldTarget(null);
        setReleaseTarget(null);
        invalidateCachedItem(target.itemId);
        showToast(body.hold ? "ระงับประกาศแล้ว" : "ปลดการระงับแล้ว");
        router.refresh();
        return;
      }
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setHoldTarget(null);
        setReleaseTarget(null);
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

  const openSeller = activeOpen ? sellerDetail(activeOpen.sellerId) : null;
  const decidedSeller = decidedDetail ? sellerDetail(decidedDetail.sellerId) : null;
  const isSellerAdmin = activeOpen
    ? activeOpen.sellerId === currentAdminId || openSeller?.user.role === "ADMIN"
    : false;

  function categoryName(categoryId: number): string {
    return meta.categories.find((c) => c.id === categoryId)?.nameTh ?? "หมวดหมู่";
  }
  function dormName(dormBuildingId: number): string {
    return meta.dormBuildings.find((d) => d.id === dormBuildingId)?.nameTh ?? "";
  }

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
              <AdminListPanel>
                {openGroups.map((group) => (
                  <AdminListRow
                    key={group.itemId}
                    selected={activeOpen?.itemId === group.itemId}
                    onClick={() => {
                      setSelectedOpenId(group.itemId);
                      setBannerError(null);
                    }}
                    media={<ListThumb baseUrl={group.coverImageBaseUrl} alt={group.title} />}
                    title={group.title}
                    subtitle={`${sellerLabel(group.sellerName, group.sellerId)} · ${formatPriceThb(group.priceThb)}`}
                    status={
                      <>
                        <Badge tone="red">{group.openReportCount} รายงาน</Badge>
                        {group.phase === "UNDER_REVIEW" ? (
                          <Badge tone="amber">ซ่อนอัตโนมัติ</Badge>
                        ) : (
                          <Badge tone="green">แสดงอยู่</Badge>
                        )}
                      </>
                    }
                  />
                ))}
              </AdminListPanel>
            }
            detail={
              activeOpen ? (
                <AdminDetailPanel>
                  <AdminDetailHero
                    media={<HeroThumb baseUrl={activeOpen.coverImageBaseUrl} alt={activeOpen.title} />}
                    badges={
                      <>
                        {activeOpen.phase === "UNDER_REVIEW" ? (
                          <Badge tone="amber">ซ่อนอัตโนมัติ</Badge>
                        ) : (
                          <AdminItemStatusBadge phase={activeOpen.phase} status={activeOpen.status} />
                        )}
                        {activeOpen.legalHold ? <Badge tone="blue">ระงับไว้เป็นหลักฐาน</Badge> : null}
                        {openDetail ? (
                          <>
                            <Badge tone="gray">{categoryName(openDetail.categoryId)}</Badge>
                            {openDetail.dormBuildingId ? (
                              <Badge tone="blue">{dormName(openDetail.dormBuildingId)}</Badge>
                            ) : null}
                          </>
                        ) : null}
                      </>
                    }
                    title={activeOpen.title}
                    price={formatPriceThb(activeOpen.priceThb)}
                    meta={[
                      `ผู้ขาย ${sellerLabel(activeOpen.sellerName, activeOpen.sellerId)}`,
                      openSeller?.user.isChulaVerified ? "นิสิตจุฬาฯ ยืนยันแล้ว" : null,
                      openSeller
                        ? formatAccountAgeDaysThai(
                            accountAgeDaysFromIso(openSeller.user.createdAt, nowDate),
                          )
                        : null,
                      openDetail
                        ? formatTimeUntilThai("หมดอายุใน", openDetail.expiresAt, nowDate)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />

                  {openDetail?.description ? (
                    <p className="line-clamp-4 wrap-anywhere whitespace-pre-line text-[15px] leading-[22px] text-text">
                      {openDetail.description}
                    </p>
                  ) : null}

                  <AdminDivider />

                  <div className="flex flex-col gap-[18px]">
                    <AdminSectionTitle>รายงาน ({activeOpen.reports.length})</AdminSectionTitle>
                    {activeOpen.reports.map((rep) => (
                      <AdminDetailRowCard
                        key={rep.id}
                        badge={<AdminReportReasonBadge reason={rep.reason} />}
                        primary={rep.details || "ไม่มีรายละเอียดเพิ่มเติม"}
                        secondary={[
                          reporterLine(rep),
                          rep.countsTowardAutoHide ? null : "ไม่นับรวมซ่อนอัตโนมัติ",
                          formatAdminRelativeTime(rep.createdAt, nowDate),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      />
                    ))}
                  </div>

                  <AdminActionsRow>
                    {activeOpen.phase === "UNDER_REVIEW" ? (
                      <Button
                        variant="secondary"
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
                        variant="ghost"
                        disabled={mutating}
                        onClick={() => {
                          setDialogError(null);
                          setHoldTarget(activeOpen);
                        }}
                      >
                        ระงับไว้เป็นหลักฐาน
                      </Button>
                    )}
                    <Link
                      href={sellerProfileHref(activeOpen.sellerId)}
                      className={buttonClasses({ variant: "ghost" })}
                    >
                      ดูผู้ขาย
                    </Link>
                    <Link
                      href={`/admin/logs?targetId=${encodeURIComponent(activeOpen.itemId)}`}
                      className={buttonClasses({ variant: "ghost" })}
                    >
                      ดูบันทึกการใช้งาน
                    </Link>
                    {activeOpen.phase === "LIVE" ? (
                      <Link
                        href={`/items/${activeOpen.itemId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClasses({ variant: "ghost" })}
                      >
                        <span>เปิดหน้าประกาศ</span>
                        <ExternalLink className="h-4 w-4" aria-hidden="true" />
                      </Link>
                    ) : null}
                  </AdminActionsRow>

                  <AdminAuditFooterNote />
                </AdminDetailPanel>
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
            <AdminListPanel>
              {decidedGroups.map((group) => {
                const detail = itemDetails.get(group.itemId);
                return (
                  <AdminListRow
                    key={group.itemId}
                    selected={activeDecided?.itemId === group.itemId}
                    onClick={() => {
                      setSelectedDecidedId(group.itemId);
                      setBannerError(null);
                    }}
                    media={<ListThumb baseUrl={detail?.coverImageBaseUrl ?? ""} alt={group.itemTitle} />}
                    title={group.itemTitle}
                    subtitle={
                      detail
                        ? `${sellerLabel(detail.sellerName, detail.sellerId)} · ${formatPriceThb(detail.priceThb)}`
                        : `${group.reports.length} รายงาน`
                    }
                    status={
                      <>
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
                      </>
                    }
                  />
                );
              })}
            </AdminListPanel>
          }
          detail={
            activeDecided ? (
              <AdminDetailPanel>
                <AdminDetailHero
                  media={
                    <HeroThumb
                      baseUrl={decidedDetail?.coverImageBaseUrl ?? ""}
                      alt={activeDecided.itemTitle}
                    />
                  }
                  badges={
                    <>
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
                          <Badge tone="gray">{categoryName(decidedDetail.categoryId)}</Badge>
                          {decidedDetail.dormBuildingId ? (
                            <Badge tone="blue">{dormName(decidedDetail.dormBuildingId)}</Badge>
                          ) : null}
                        </>
                      ) : null}
                    </>
                  }
                  title={decidedDetail?.title ?? activeDecided.itemTitle}
                  price={decidedDetail ? formatPriceThb(decidedDetail.priceThb) : undefined}
                  meta={
                    decidedDetail
                      ? [
                          `ผู้ขาย ${sellerLabel(decidedDetail.sellerName, decidedDetail.sellerId)}`,
                          decidedSeller
                            ? formatAccountAgeDaysThai(
                                accountAgeDaysFromIso(decidedSeller.user.createdAt, nowDate),
                              )
                            : null,
                          decidedDetail.endedAt
                            ? `สิ้นสุด ${formatThaiShortDate(decidedDetail.endedAt)}`
                            : null,
                          !decidedDetail.legalHold && decidedDetail.endedAt
                            ? "รูปภาพถูกลบแล้ว"
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")
                      : undefined
                  }
                />

                <AdminDivider />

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

                <div className="flex flex-col gap-[18px]">
                  <AdminSectionTitle>
                    รายงาน ({activeDecided.reports.length}) ·{" "}
                    {activeDecided.status === "UPHELD" ? "ยืนยันการละเมิด" : "ไม่พบการละเมิด"}
                  </AdminSectionTitle>
                  {activeDecided.reports.map((rep) => {
                    const entry = decidedDetail?.reports.find((r) => r.id === rep.id);
                    return (
                      <AdminDetailRowCard
                        key={rep.id}
                        badge={<AdminReportReasonBadge reason={rep.reason} />}
                        primary={rep.details || "ไม่มีรายละเอียดเพิ่มเติม"}
                        secondary={
                          entry
                            ? `${reporterLine(entry)} · ${formatThaiShortDate(rep.createdAt)}`
                            : `ส่งรายงาน ${formatThaiShortDate(rep.createdAt)}`
                        }
                      />
                    );
                  })}
                </div>

                <AdminActionsRow>
                  {decidedDetail ? (
                    <Link
                      href={sellerProfileHref(decidedDetail.sellerId)}
                      className={buttonClasses({ variant: "secondary" })}
                    >
                      ดูผู้ขาย
                    </Link>
                  ) : null}
                  <Link
                    href={`/admin/logs?targetId=${encodeURIComponent(activeDecided.itemId)}`}
                    className={buttonClasses({ variant: "ghost" })}
                  >
                    ดูบันทึกการใช้งาน
                  </Link>
                  {decidedDetail?.phase === "LIVE" ? (
                    <Link
                      href={`/items/${decidedDetail.id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={buttonClasses({ variant: "ghost" })}
                    >
                      <span>เปิดหน้าประกาศ</span>
                      <ExternalLink className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  ) : null}
                </AdminActionsRow>

                <AdminAuditFooterNote />
              </AdminDetailPanel>
            ) : (
              <AdminDetailEmpty />
            )
          }
        />
      )}

      {/* Restore confirmation */}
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
                sellerDetail(removeTarget.sellerId)?.user.role === "ADMIN"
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
                name: sellerLabel(banTarget.sellerName, banTarget.sellerId),
                liveListings: openSeller?.user.liveListings ?? 1,
                upheldReports: openSeller?.user.upheldReports,
                accountAgeDays: openSeller
                  ? accountAgeDaysFromIso(openSeller.user.createdAt, nowDate)
                  : undefined,
                avatarUrl: openSeller?.user.avatarUrl ?? null,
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
                stateLabel: openDetail
                  ? adminItemStateWithDate(openDetail)
                  : releaseTarget.phase === "UNDER_REVIEW"
                    ? "ซ่อนอัตโนมัติ"
                    : undefined,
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
