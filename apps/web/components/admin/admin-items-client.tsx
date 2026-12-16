"use client";

import type {
  AdminItemDetail,
  AdminItemSummary,
  AdminLegalHoldRequest,
  AdminUserDetail,
  MetaResponse,
  Phase,
  ReportReason,
} from "@chula-marketplace/shared";
import { LIMITS } from "@chula-marketplace/shared";
import { ExternalLink, FilePlus2, FileSearch, Search, User, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  fetchAdminItemDetailAction,
  fetchAdminUserDetailAction,
  queryAdminItemsAction,
  removeAdminItemAction,
  restoreAdminItemAction,
  setAdminLegalHoldAction,
} from "@/app/admin/actions";
import { AdminAuditFooterNote, AdminItemStatusBadge } from "@/components/admin/admin-badges";
import {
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
import { Chip } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ui/listing-image";
import { useToast } from "@/components/ui/toast";
import {
  ADMIN_REMOVAL_REASON_LABELS,
  LEGAL_HOLD_REASON_LABELS,
  adminErrorCopy,
  extractItemIdFromInput,
  shortHexId,
} from "@/lib/copy/admin";
import { formatPriceThb, formatThaiShortDate, formatThaiShortDateTime } from "@/lib/format";

function suggestReasonFromDetail(detail: AdminItemDetail): ReportReason {
  const open = detail.reports.filter((r) => r.status === "OPEN");
  const pool = open.length > 0 ? open : detail.reports;
  if (pool.length === 0) return "SCAM";
  const counts = new Map<ReportReason, number>();
  for (const r of pool) {
    counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  }
  let best: ReportReason = pool[0]!.reason;
  let bestCount = -1;
  for (const [reason, count] of counts.entries()) {
    if (count > bestCount) {
      best = reason;
      bestCount = count;
    }
  }
  return best;
}

export function AdminItemsClient({
  currentAdminId,
  initialItems,
  initialDetail,
  initialQuery,
  meta,
}: {
  currentAdminId?: string;
  initialItems: AdminItemSummary[];
  initialDetail: AdminItemDetail | null;
  initialQuery: { q: string; phase?: Phase; held?: boolean };
  meta: MetaResponse;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const [items, setItems] = useState<AdminItemSummary[]>(initialItems);
  const [searchInput, setSearchInput] = useState(initialQuery.q);
  const [phaseFilter, setPhaseFilter] = useState<Phase | undefined>(initialQuery.phase);
  const [heldFilter, setHeldFilter] = useState<boolean | undefined>(initialQuery.held);
  const [selectedId, setSelectedId] = useState<string | null>(
    initialDetail?.id ?? initialItems[0]?.id ?? null,
  );
  const [detailCache, setDetailCache] = useState<Record<string, AdminItemDetail | "missing">>(
    () => (initialDetail ? { [initialDetail.id]: initialDetail } : {}),
  );
  const [sellerCache, setSellerCache] = useState<Record<string, AdminUserDetail | "missing">>({});

  const [searching, startSearchTransition] = useTransition();
  const [mutating, startMutateTransition] = useTransition();
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // Dialog states
  const [holdOpen, setHoldOpen] = useState(false);
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [dialogError, setDialogError] = useState<string | null>(null);

  const selectedSummary = useMemo(
    () => items.find((item) => item.id === selectedId) ?? items[0] ?? null,
    [items, selectedId],
  );

  const activeDetail = useMemo(() => {
    if (!selectedSummary) return null;
    const cached = detailCache[selectedSummary.id];
    return cached && cached !== "missing" ? cached : null;
  }, [detailCache, selectedSummary]);

  async function loadDetail(itemId: string, force = false) {
    if (!force && detailCache[itemId] !== undefined) return;
    setLoadingDetail(true);
    const res = await fetchAdminItemDetailAction(itemId);
    setLoadingDetail(false);
    setDetailCache((prev) => ({
      ...prev,
      [itemId]: res.ok ? res.data : "missing",
    }));
  }

  function runQuery(next: { q: string; phase?: Phase; held?: boolean }, preferId?: string) {
    setBannerError(null);
    const normalizedQ = extractItemIdFromInput(next.q) ?? next.q.trim();
    startSearchTransition(async () => {
      const res = await queryAdminItemsAction({
        q: normalizedQ || undefined,
        phase: next.phase,
        held: next.held,
      });
      if (!res.ok) {
        setBannerError(adminErrorCopy(res.code));
        return;
      }
      setItems(res.data.items);
      const nextSelected =
        (preferId && res.data.items.some((i) => i.id === preferId)
          ? preferId
          : res.data.items[0]?.id) ?? null;
      setSelectedId(nextSelected);
      if (nextSelected) {
        void loadDetail(nextSelected, true);
      }
    });
  }

  function selectFilterChip(next: { phase?: Phase; held?: boolean }) {
    setPhaseFilter(next.phase);
    setHeldFilter(next.held);
    runQuery({ q: searchInput, phase: next.phase, held: next.held });
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    runQuery({ q: searchInput, phase: phaseFilter, held: heldFilter });
  }

  function handleSelectRow(item: AdminItemSummary) {
    setSelectedId(item.id);
    setBannerError(null);
    void loadDetail(item.id);
  }

  function refreshCurrent(itemId: string) {
    setDetailCache((prev) => {
      const next = { ...prev };
      delete next[itemId];
      return next;
    });
    runQuery({ q: searchInput, phase: phaseFilter, held: heldFilter }, itemId);
    router.refresh();
  }

  function handleHoldSubmit(body: AdminLegalHoldRequest) {
    if (!selectedSummary) return;
    const itemId = selectedSummary.id;
    const isEnded =
      selectedSummary.status !== "ACTIVE" && selectedSummary.status !== "UNDER_REVIEW";
    setDialogError(null);
    setBannerError(null);
    startMutateTransition(async () => {
      const res = await setAdminLegalHoldAction(itemId, body);
      if (res.ok) {
        setHoldOpen(false);
        setReleaseOpen(false);
        showToast(
          body.hold
            ? "ระงับประกาศแล้ว"
            : isEnded
              ? "ปลดการระงับแล้ว กำลังลบรูปภาพ"
              : "ปลดการระงับแล้ว",
        );
        refreshCurrent(itemId);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setHoldOpen(false);
        setReleaseOpen(false);
        setBannerError(adminErrorCopy(res.code, body.hold ? "legal_hold" : "release_hold"));
        refreshCurrent(itemId);
        return;
      }
      setDialogError(adminErrorCopy(res.code, body.hold ? "legal_hold" : "release_hold"));
    });
  }

  function handleRemoveSubmit(payload: {
    reason: ReportReason;
    banSeller: boolean;
    legalHold: boolean;
  }) {
    if (!selectedSummary) return;
    const target = selectedSummary;
    setDialogError(null);
    setBannerError(null);
    startMutateTransition(async () => {
      const res = await removeAdminItemAction({
        itemId: target.id,
        sellerId: target.sellerId,
        reason: payload.reason,
        banSeller: payload.banSeller,
        legalHold: payload.legalHold,
        alreadyHeld: target.legalHold,
      });
      if (res.ok) {
        setRemoveOpen(false);
        showToast(
          payload.banSeller
            ? `แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`
            : "ลบประกาศแล้ว",
        );
        refreshCurrent(target.id);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRemoveOpen(false);
        setBannerError(adminErrorCopy(res.code, payload.banSeller ? "user" : "report_decision"));
        refreshCurrent(target.id);
        return;
      }
      setDialogError(adminErrorCopy(res.code, res.code === "FORBIDDEN" ? "user" : "report_decision"));
    });
  }

  function handleRestoreConfirm() {
    if (!selectedSummary) return;
    const itemId = selectedSummary.id;
    setDialogError(null);
    setBannerError(null);
    startMutateTransition(async () => {
      const res = await restoreAdminItemAction(itemId);
      if (res.ok) {
        setRestoreOpen(false);
        showToast("คืนสถานะประกาศแล้ว");
        refreshCurrent(itemId);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRestoreOpen(false);
        setBannerError(adminErrorCopy(res.code, "report_decision"));
        refreshCurrent(itemId);
        return;
      }
      setDialogError(adminErrorCopy(res.code, "report_decision"));
    });
  }

  const displayItem = activeDetail ?? selectedSummary;
  const selectedSellerId = displayItem?.sellerId;
  const sellerLookupNeeded =
    selectedSellerId !== undefined &&
    selectedSellerId !== currentAdminId &&
    (displayItem?.status === "ACTIVE" || displayItem?.status === "UNDER_REVIEW");

  useEffect(() => {
    if (!sellerLookupNeeded || !selectedSellerId) return;
    if (sellerCache[selectedSellerId] !== undefined) return;
    let cancelled = false;
    fetchAdminUserDetailAction(selectedSellerId).then((res) => {
      if (cancelled) return;
      setSellerCache((prev) => ({
        ...prev,
        [selectedSellerId]: res.ok ? res.data : "missing",
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [sellerLookupNeeded, selectedSellerId, sellerCache]);

  const cachedSeller =
    selectedSellerId && sellerCache[selectedSellerId] && sellerCache[selectedSellerId] !== "missing"
      ? (sellerCache[selectedSellerId] as AdminUserDetail)
      : null;
  const isSellerAdmin = displayItem
    ? displayItem.sellerId === currentAdminId || cachedSeller?.user.role === "ADMIN"
    : false;
  const isAllSelected = phaseFilter === undefined && heldFilter === undefined;
  const isEnded =
    displayItem !== null &&
    displayItem.status !== "ACTIVE" &&
    displayItem.status !== "UNDER_REVIEW";

  const contactEntries = useMemo(() => {
    if (!activeDetail?.contactLinks) return [];
    const entries: Array<{ channel: string; value: string }> = [];
    if (activeDetail.contactLinks.line) {
      entries.push({ channel: "LINE", value: activeDetail.contactLinks.line });
    }
    if (activeDetail.contactLinks.instagram) {
      entries.push({ channel: "Instagram", value: activeDetail.contactLinks.instagram });
    }
    if (activeDetail.contactLinks.facebook) {
      entries.push({ channel: "Facebook", value: activeDetail.contactLinks.facebook });
    }
    return entries;
  }, [activeDetail]);

  return (
    <div>
      <AdminPageHeader
        title="ประกาศทั้งหมด"
        subtitle={`ทุกสถานะ รวมประกาศที่สิ้นสุดแล้วในช่วง ${LIMITS.endedRetentionDays} วัน`}
        actions={
          <>
            <Chip
              selected={isAllSelected}
              onClick={() => selectFilterChip({ phase: undefined, held: undefined })}
            >
              ทั้งหมด
            </Chip>
            <Chip
              selected={phaseFilter === "LIVE" && heldFilter === undefined}
              onClick={() => selectFilterChip({ phase: "LIVE", held: undefined })}
            >
              แสดงอยู่
            </Chip>
            <Chip
              selected={phaseFilter === "UNDER_REVIEW" && heldFilter === undefined}
              onClick={() => selectFilterChip({ phase: "UNDER_REVIEW", held: undefined })}
            >
              รอตรวจ
            </Chip>
            <Chip
              selected={phaseFilter === "ENDED" && heldFilter === undefined}
              onClick={() => selectFilterChip({ phase: "ENDED", held: undefined })}
            >
              สิ้นสุด
            </Chip>
            <Chip
              selected={heldFilter === true && phaseFilter === undefined}
              onClick={() => selectFilterChip({ phase: undefined, held: true })}
            >
              ระงับไว้
            </Chip>
          </>
        }
      />

      {bannerError ? (
        <div className="mb-4">
          <AdminInfoNotice tone="warning">{bannerError}</AdminInfoNotice>
        </div>
      ) : null}

      <AdminSplitLayout
        listHeader={
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-text-subtle"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="ค้นหาชื่อประกาศหรือรหัสประกาศ"
              aria-label="ค้นหาชื่อประกาศหรือรหัสประกาศ"
              className="h-11 w-full rounded-[12px] border border-border bg-surface pr-9 pl-10 text-[15px] text-text placeholder:text-text-subtle focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
            {searchInput ? (
              <button
                type="button"
                aria-label="ล้างคำค้นหา"
                onClick={() => {
                  setSearchInput("");
                  runQuery({ q: "", phase: phaseFilter, held: heldFilter });
                }}
                className="absolute top-1/2 right-2.5 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </form>
        }
        list={
          searching ? (
            <div className="rounded-[16px] border border-border bg-surface p-6 text-center text-[14px] text-text-muted">
              กำลังค้นหาประกาศ…
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-[16px] border border-border bg-surface p-6 text-center text-[14px] text-text-muted">
              ไม่พบประกาศตามเงื่อนไขที่ค้นหา
            </div>
          ) : (
            <div className="overflow-hidden rounded-[16px] border border-border bg-surface divide-y divide-border">
              {items.map((item) => {
                const selected = selectedSummary?.id === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectRow(item)}
                    className={[
                      "flex w-full items-center gap-3 p-3.5 text-left transition-colors cursor-pointer",
                      selected ? "bg-primary-soft/70" : "hover:bg-surface-muted/60",
                    ].join(" ")}
                  >
                    <ListingImage
                      baseUrl={item.coverImageBaseUrl}
                      alt={item.title}
                      sizes="48px"
                      className="h-12 w-12 shrink-0 rounded-[10px]"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] leading-[22px] font-medium text-text">
                        {item.title}
                      </p>
                      <p className="mt-0.5 truncate text-[13px] leading-[18px] text-text-muted">
                        {item.sellerName ?? `ผู้ใช้ ${shortHexId(item.sellerId)}`} ·{" "}
                        {formatPriceThb(item.priceThb)}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1">
                      <AdminItemStatusBadge phase={item.phase} status={item.status} />
                      {item.legalHold ? <Badge tone="blue">ระงับไว้</Badge> : null}
                    </div>
                  </button>
                );
              })}
            </div>
          )
        }
        detail={
          displayItem ? (
            <section className="flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-5">
              <div className="flex items-start gap-4">
                <ListingImage
                  baseUrl={displayItem.coverImageBaseUrl}
                  alt={displayItem.title}
                  sizes="112px"
                  className="h-28 w-28 shrink-0 rounded-[14px]"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <AdminItemStatusBadge phase={displayItem.phase} status={displayItem.status} />
                    {displayItem.legalHold ? <Badge tone="blue">ระงับไว้เป็นหลักฐาน</Badge> : null}
                    <Badge tone="gray">
                      {meta.categories.find((c) => c.id === displayItem.categoryId)?.nameTh ??
                        "หมวดหมู่"}
                    </Badge>
                    {displayItem.dormBuildingId ? (
                      <Badge tone="gray">
                        {meta.dormBuildings.find((d) => d.id === displayItem.dormBuildingId)
                          ?.nameTh ?? ""}
                      </Badge>
                    ) : null}
                  </div>
                  <h2 className="mt-2 wrap-anywhere text-[20px] leading-[28px] font-semibold text-text">
                    {displayItem.title}
                  </h2>
                  <p className="mt-0.5 text-[18px] leading-[26px] font-bold text-primary">
                    {formatPriceThb(displayItem.priceThb)}
                  </p>
                  <p className="mt-1 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
                    ผู้ขาย{" "}
                    {displayItem.sellerName ?? `ผู้ใช้ ${shortHexId(displayItem.sellerId)}`} ·{" "}
                    ลงประกาศ {formatThaiShortDate(displayItem.publishedAt)}
                    {displayItem.endedAt
                      ? ` · ${displayItem.status === "REMOVED_BY_ADMIN" ? "ลบเมื่อ" : "สิ้นสุด"} ${formatThaiShortDate(displayItem.endedAt)}`
                      : ` · หมดอายุ ${formatThaiShortDate(displayItem.expiresAt)}`}
                    {displayItem.removalReason
                      ? ` (${ADMIN_REMOVAL_REASON_LABELS[displayItem.removalReason]})`
                      : ""}
                  </p>
                </div>
              </div>

              {displayItem.legalHold ? (
                <AdminInfoNotice tone="info">
                  ระงับตั้งแต่{" "}
                  {displayItem.legalHoldSince
                    ? formatThaiShortDateTime(displayItem.legalHoldSince)
                    : "—"}
                  {displayItem.legalHoldReason
                    ? ` · เหตุผล: ${LEGAL_HOLD_REASON_LABELS[displayItem.legalHoldReason]}`
                    : ""}
                  {" · "}รูปภาพและช่องทางติดต่อจะไม่ถูกลบจนกว่าจะปลดการระงับ
                </AdminInfoNotice>
              ) : null}

              {loadingDetail && !activeDetail ? (
                <p className="text-[14px] text-text-muted">กำลังโหลดรายละเอียดประกาศ…</p>
              ) : activeDetail ? (
                <>
                  {activeDetail.description ? (
                    <div className="rounded-[12px] bg-bg px-3.5 py-2.5 wrap-anywhere text-[14px] leading-[22px] text-text-muted whitespace-pre-line">
                      {activeDetail.description}
                    </div>
                  ) : null}

                  <hr className="border-border" />

                  <div className="flex flex-col gap-2.5">
                    <h3 className="text-[17px] leading-[24px] font-semibold text-text">
                      ช่องทางติดต่อ{displayItem.legalHold ? " (เก็บไว้ระหว่างระงับ)" : ""}
                    </h3>
                    {contactEntries.length > 0 ? (
                      contactEntries.map((entry) => (
                        <AdminDetailRowCard
                          key={entry.channel}
                          badge={<Badge tone="gray">{entry.channel}</Badge>}
                          primary={
                            <span className="break-all font-medium text-text">{entry.value}</span>
                          }
                          secondary={`บันทึกไว้ตอนลงประกาศ ${formatThaiShortDate(displayItem.publishedAt)}`}
                        />
                      ))
                    ) : (
                      <p className="text-[14px] text-text-muted">
                        ช่องทางติดต่อถูกล้างแล้วเมื่อประกาศสิ้นสุด
                      </p>
                    )}
                  </div>
                </>
              ) : null}

              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                {displayItem.legalHold ? (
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
                )}

                {displayItem.status === "UNDER_REVIEW" ? (
                  <Button
                    variant="secondary"
                    size="lg"
                    disabled={mutating}
                    onClick={() => {
                      setDialogError(null);
                      setRestoreOpen(true);
                    }}
                  >
                    คืนสถานะประกาศ
                  </Button>
                ) : null}

                {displayItem.status === "ACTIVE" || displayItem.status === "UNDER_REVIEW" ? (
                  <Button
                    variant="danger"
                    size="lg"
                    disabled={mutating}
                    onClick={() => {
                      setDialogError(null);
                      setRemoveOpen(true);
                    }}
                  >
                    ลบประกาศ
                  </Button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <Link
                  href={`/admin/users?q=${encodeURIComponent(displayItem.sellerId)}&user=${encodeURIComponent(displayItem.sellerId)}`}
                  className={buttonClasses({ variant: "ghost", size: "sm" })}
                >
                  <User className="h-4 w-4" aria-hidden="true" />
                  <span>ดูผู้ขาย</span>
                </Link>
                <Link
                  href={`/admin/logs?targetId=${encodeURIComponent(displayItem.id)}`}
                  className={buttonClasses({ variant: "ghost", size: "sm" })}
                >
                  <FileSearch className="h-4 w-4" aria-hidden="true" />
                  <span>ดูบันทึกการใช้งาน</span>
                </Link>
                <Link
                  href={`/admin/takedowns?recordItem=${encodeURIComponent(displayItem.id)}`}
                  className={buttonClasses({ variant: "ghost", size: "sm" })}
                >
                  <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                  <span>บันทึกคำขอลบเนื้อหา</span>
                </Link>
                {displayItem.phase === "LIVE" ? (
                  <Link
                    href={`/items/${displayItem.id}`}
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

      <AdminLegalHoldDialog
        open={holdOpen}
        onClose={() => setHoldOpen(false)}
        item={
          displayItem
            ? {
                id: displayItem.id,
                title: displayItem.title,
                priceThb: displayItem.priceThb,
                sellerName: displayItem.sellerName,
                coverImageBaseUrl: displayItem.coverImageBaseUrl,
                reportCount: displayItem.openReportCount,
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
          displayItem
            ? {
                id: displayItem.id,
                title: displayItem.title,
                priceThb: displayItem.priceThb,
                coverImageBaseUrl: displayItem.coverImageBaseUrl,
                legalHoldSince: displayItem.legalHoldSince,
                isEnded,
              }
            : null
        }
        loading={mutating}
        error={dialogError}
        onSubmit={handleHoldSubmit}
      />

      <AdminRemoveDialog
        open={removeOpen}
        onClose={() => setRemoveOpen(false)}
        allowBanSeller={!isSellerAdmin}
        item={
          displayItem
            ? {
                itemId: displayItem.id,
                title: displayItem.title,
                priceThb: displayItem.priceThb,
                sellerName: displayItem.sellerName,
                coverImageBaseUrl: displayItem.coverImageBaseUrl,
                legalHold: displayItem.legalHold,
                suggestedReason: activeDetail ? suggestReasonFromDetail(activeDetail) : "SCAM",
                reports: activeDetail?.reports.filter((r) => r.status === "OPEN") ?? [],
              }
            : null
        }
        loading={mutating}
        error={dialogError}
        onSubmit={handleRemoveSubmit}
      />

      <ConfirmDialog
        open={restoreOpen}
        onClose={() => {
          if (!mutating) setRestoreOpen(false);
        }}
        onConfirm={handleRestoreConfirm}
        title={displayItem ? `คืนสถานะ “${displayItem.title}”?` : "คืนสถานะประกาศ?"}
        description={
          <div className="flex flex-col gap-2">
            <p>
              รายงานที่เปิดอยู่ {displayItem?.openReportCount ?? 0} รายการจะถูกปิดว่าไม่พบการละเมิด
            </p>
            {dialogError ? <p className="font-medium text-danger">{dialogError}</p> : null}
          </div>
        }
        confirmLabel="คืนสถานะ"
        variant="primary"
        loading={mutating}
      />
    </div>
  );
}
