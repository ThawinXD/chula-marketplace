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
import { ExternalLink, Search, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  fetchAdminItemDetailAction,
  fetchAdminUserDetailAction,
  queryAdminItemsAction,
  removeAdminItemAction,
  restoreAdminItemAction,
  setAdminLegalHoldAction,
} from "@/app/admin/actions";
import { handleAdminAuthFailure } from "@/components/admin/admin-auth-redirect";
import { runSafeAction } from "@/lib/safe-action";
import { invalidateSearchSuggestions } from "@/lib/search-suggestions-client";
import { AdminAuditFooterNote, AdminItemStatusBadge } from "@/components/admin/admin-badges";
import {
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
  AdminListMessage,
  AdminListPanel,
  AdminListRow,
  AdminPageHeader,
  AdminSearchBox,
  AdminSectionTitle,
  AdminSplitLayout,
} from "@/components/admin/admin-primitives";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ui/listing-image";
import { useToast } from "@/components/ui/toast";
import {
  ADMIN_REMOVAL_REASON_SHORT,
  LEGAL_HOLD_REASON_LABELS,
  adminErrorCopy,
  adminItemStateWithDate,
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

function replaceItemsUrl(params: {
  q?: string;
  phase?: Phase;
  held?: boolean;
  item?: string;
}) {
  if (typeof window === "undefined") return;
  const sp = new URLSearchParams();
  if (params.q) sp.set("q", params.q);
  if (params.phase) sp.set("phase", params.phase);
  if (params.held !== undefined) sp.set("held", String(params.held));
  if (params.item) sp.set("item", params.item);
  const qs = sp.toString();
  const target = qs ? `/admin/items?${qs}` : "/admin/items";
  try {
    window.history.replaceState(window.history.state, "", target);
  } catch {
    // Ignore history restrictions in synthetic test environments
  }
}

export function AdminItemsClient({
  currentAdminId,
  initialItems,
  initialDetail,
  initialSelectedId,
  initialQuery,
  meta,
}: {
  currentAdminId?: string;
  initialItems: AdminItemSummary[];
  initialDetail: AdminItemDetail | null;
  initialSelectedId?: string | null;
  initialQuery: { q: string; phase?: Phase; held?: boolean };
  meta: MetaResponse;
}) {
  const router = useRouter();
  const { showToast } = useToast();

  const resolvedInitialId = initialSelectedId ?? initialDetail?.id ?? initialItems[0]?.id ?? null;

  const [items, setItems] = useState<AdminItemSummary[]>(initialItems);
  const [searchInput, setSearchInput] = useState(initialQuery.q);
  const [phaseFilter, setPhaseFilter] = useState<Phase | undefined>(initialQuery.phase);
  const [heldFilter, setHeldFilter] = useState<boolean | undefined>(initialQuery.held);
  const [selectedId, setSelectedId] = useState<string | null>(resolvedInitialId);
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

  const querySeqRef = useRef(0);
  const detailSeqRef = useRef(0);

  const routeKey = JSON.stringify([
    initialQuery.q,
    initialQuery.phase ?? "",
    initialQuery.held ?? "",
    initialSelectedId ?? "",
  ]);
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  const [prevServerSnapshot, setPrevServerSnapshot] = useState(() => ({
    items: initialItems,
    detail: initialDetail,
  }));

  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    setPrevServerSnapshot({ items: initialItems, detail: initialDetail });
    setItems(initialItems);
    setSearchInput(initialQuery.q);
    setPhaseFilter(initialQuery.phase);
    setHeldFilter(initialQuery.held);
    setSelectedId(resolvedInitialId);
    setDetailCache(initialDetail ? { [initialDetail.id]: initialDetail } : {});
    setLoadingDetail(false);
    setBannerError(null);
    setDialogError(null);
    setHoldOpen(false);
    setReleaseOpen(false);
    setRemoveOpen(false);
    setRestoreOpen(false);
  } else if (
    prevServerSnapshot.items !== initialItems ||
    prevServerSnapshot.detail !== initialDetail
  ) {
    setPrevServerSnapshot({ items: initialItems, detail: initialDetail });
    setItems(initialItems);
    setSearchInput(initialQuery.q);
    setPhaseFilter(initialQuery.phase);
    setHeldFilter(initialQuery.held);
    setSelectedId(resolvedInitialId);
    if (initialDetail) {
      const detail = initialDetail;
      setDetailCache((prev) => ({ ...prev, [detail.id]: detail }));
    }
  }

  useEffect(() => {
    querySeqRef.current += 1;
    detailSeqRef.current += 1;
  }, [routeKey]);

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
    if (!force && detailCache[itemId] !== undefined) {
      detailSeqRef.current += 1;
      setLoadingDetail(false);
      return;
    }
    const seq = ++detailSeqRef.current;
    setLoadingDetail(true);
    const res = await runSafeAction(() => fetchAdminItemDetailAction(itemId));
    if (detailSeqRef.current !== seq) return;
    setLoadingDetail(false);
    if (!res.ok && handleAdminAuthFailure(router, res.code, "/admin/items")) {
      return;
    }
    setDetailCache((prev) => ({
      ...prev,
      [itemId]: res.ok ? res.data : "missing",
    }));
  }

  function runQuery(
    next: { q: string; phase?: Phase; held?: boolean },
    preferId?: string,
    options?: { preserveBanner?: boolean },
  ) {
    if (!options?.preserveBanner) setBannerError(null);
    const normalizedQ = extractItemIdFromInput(next.q) ?? next.q.trim();
    const seq = ++querySeqRef.current;
    replaceItemsUrl({ q: normalizedQ, phase: next.phase, held: next.held, item: preferId });
    startSearchTransition(async () => {
      const res = await runSafeAction(() =>
        queryAdminItemsAction({
          q: normalizedQ || undefined,
          phase: next.phase,
          held: next.held,
        }),
      );
      if (querySeqRef.current !== seq) return;
      if (!res.ok) {
        if (handleAdminAuthFailure(router, res.code, "/admin/items")) {
          return;
        }
        setBannerError(adminErrorCopy(res.code));
        return;
      }
      setItems(res.data.items);
      const nextSelected =
        (preferId && res.data.items.some((i) => i.id === preferId)
          ? preferId
          : res.data.items[0]?.id) ?? null;
      setSelectedId(nextSelected);
      replaceItemsUrl({
        q: normalizedQ,
        phase: next.phase,
        held: next.held,
        item: nextSelected ?? undefined,
      });
      if (nextSelected) {
        void loadDetail(nextSelected, true);
      } else {
        detailSeqRef.current += 1;
        setLoadingDetail(false);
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
    const normalizedQ = extractItemIdFromInput(searchInput) ?? searchInput.trim();
    replaceItemsUrl({
      q: normalizedQ,
      phase: phaseFilter,
      held: heldFilter,
      item: item.id,
    });
    void loadDetail(item.id);
  }

  function refreshCurrent(
    itemId: string,
    sellerId?: string,
    extraInvalidatedIds: readonly string[] = [],
    options?: { preserveBanner?: boolean },
  ) {
    setDetailCache((prev) => {
      const next = { ...prev };
      delete next[itemId];
      for (const extraId of extraInvalidatedIds) {
        delete next[extraId];
      }
      return next;
    });
    if (sellerId) {
      setSellerCache((prev) => {
        if (prev[sellerId] === undefined) return prev;
        const next = { ...prev };
        delete next[sellerId];
        return next;
      });
    }
    runQuery({ q: searchInput, phase: phaseFilter, held: heldFilter }, itemId, options);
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
      const res = await runSafeAction(() => setAdminLegalHoldAction(itemId, body));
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
      if (handleAdminAuthFailure(router, res.code, "/admin/items")) {
        setHoldOpen(false);
        setReleaseOpen(false);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setHoldOpen(false);
        setReleaseOpen(false);
        setBannerError(adminErrorCopy(res.code, body.hold ? "legal_hold" : "release_hold"));
        refreshCurrent(itemId, undefined, [], { preserveBanner: true });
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
      const res = await runSafeAction(() =>
        removeAdminItemAction({
          itemId: target.id,
          sellerId: target.sellerId,
          reason: payload.reason,
          banSeller: payload.banSeller,
          legalHold: payload.legalHold,
          alreadyHeld: target.legalHold,
        }),
      );
      if (res.ok) {
        invalidateSearchSuggestions();
        setRemoveOpen(false);
        showToast(
          payload.banSeller
            ? `แบนผู้ใช้แล้ว ลบประกาศ ${res.data.removedItemIds.length} รายการ`
            : "ลบประกาศแล้ว",
        );
        refreshCurrent(target.id, target.sellerId, res.data.removedItemIds);
        return;
      }
      if (handleAdminAuthFailure(router, res.code, "/admin/items")) {
        setRemoveOpen(false);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRemoveOpen(false);
        setBannerError(adminErrorCopy(res.code, payload.banSeller ? "user" : "report_decision"));
        refreshCurrent(target.id, target.sellerId, [], { preserveBanner: true });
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
      const res = await runSafeAction(() => restoreAdminItemAction(itemId));
      if (res.ok) {
        invalidateSearchSuggestions();
        setRestoreOpen(false);
        showToast("คืนสถานะประกาศแล้ว");
        refreshCurrent(itemId);
        return;
      }
      if (handleAdminAuthFailure(router, res.code, "/admin/items")) {
        setRestoreOpen(false);
        return;
      }
      if (res.code === "INVALID_STATE" || res.code === "NOT_FOUND") {
        setRestoreOpen(false);
        setBannerError(adminErrorCopy(res.code, "report_decision"));
        refreshCurrent(itemId, undefined, [], { preserveBanner: true });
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
  const missingSellerDetail = Boolean(
    sellerLookupNeeded && selectedSellerId && sellerCache[selectedSellerId] === undefined,
  );

  useEffect(() => {
    if (!missingSellerDetail || !selectedSellerId) return;
    const sellerId = selectedSellerId;
    let cancelled = false;
    void runSafeAction(() => fetchAdminUserDetailAction(sellerId)).then((res) => {
      if (cancelled) return;
      if (!res.ok && handleAdminAuthFailure(router, res.code, "/admin/items")) {
        return;
      }
      setSellerCache((prev) => ({
        ...prev,
        [sellerId]: res.ok ? res.data : "missing",
      }));
    });
    return () => {
      cancelled = true;
    };
  }, [missingSellerDetail, selectedSellerId, router]);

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
          <AdminSearchBox
            value={searchInput}
            onChange={setSearchInput}
            onSubmit={handleSearchSubmit}
            onClear={() => {
              setSearchInput("");
              runQuery({ q: "", phase: phaseFilter, held: heldFilter });
            }}
            placeholder="ค้นหาชื่อประกาศหรือรหัสประกาศ"
            icon={<Search className="h-5 w-5" aria-hidden="true" />}
            clearIcon={<X className="h-3.5 w-3.5" />}
          />
        }
        list={
          searching ? (
            <AdminListMessage>กำลังค้นหาประกาศ…</AdminListMessage>
          ) : items.length === 0 ? (
            <AdminListMessage>ไม่พบประกาศตามเงื่อนไขที่ค้นหา</AdminListMessage>
          ) : (
            <AdminListPanel>
              {items.map((item) => (
                <AdminListRow
                  key={item.id}
                  selected={selectedSummary?.id === item.id}
                  onClick={() => handleSelectRow(item)}
                  media={
                    <ListingImage
                      baseUrl={item.coverImageBaseUrl}
                      alt={item.title}
                      sizes="48px"
                      className="h-12 w-12 shrink-0 rounded-[8px]"
                    />
                  }
                  title={item.title}
                  subtitle={`${item.sellerName ?? `ผู้ใช้ ${shortHexId(item.sellerId)}`} · ${formatPriceThb(item.priceThb)}`}
                  status={
                    <>
                      <AdminItemStatusBadge phase={item.phase} status={item.status} />
                      {item.legalHold ? <Badge tone="blue">ระงับไว้</Badge> : null}
                    </>
                  }
                />
              ))}
            </AdminListPanel>
          )
        }
        detail={
          displayItem ? (
            <AdminDetailPanel>
              <AdminDetailHero
                media={
                  <ListingImage
                    baseUrl={displayItem.coverImageBaseUrl}
                    alt={displayItem.title}
                    sizes="112px"
                    className="h-28 w-28 shrink-0 rounded-[12px]"
                  />
                }
                badges={
                  <>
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
                  </>
                }
                title={displayItem.title}
                price={formatPriceThb(displayItem.priceThb)}
                meta={
                  <>
                    ผู้ขาย{" "}
                    {displayItem.sellerName ?? `ผู้ใช้ ${shortHexId(displayItem.sellerId)}`} ·{" "}
                    ลงประกาศ {formatThaiShortDate(displayItem.publishedAt)}
                    {displayItem.endedAt
                      ? ` · ${displayItem.status === "REMOVED_BY_ADMIN" ? "ลบเมื่อ" : "สิ้นสุด"} ${formatThaiShortDate(displayItem.endedAt)}`
                      : ` · หมดอายุ ${formatThaiShortDate(displayItem.expiresAt)}`}
                    {displayItem.removalReason
                      ? ` (${ADMIN_REMOVAL_REASON_SHORT[displayItem.removalReason]})`
                      : ""}
                  </>
                }
              />

              {activeDetail?.description ? (
                <p className="line-clamp-4 wrap-anywhere whitespace-pre-line text-[15px] leading-[22px] text-text">
                  {activeDetail.description}
                </p>
              ) : null}

              <AdminDivider />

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
                <p className="text-[15px] text-text-muted">กำลังโหลดรายละเอียดประกาศ…</p>
              ) : activeDetail ? (
                <div className="flex flex-col gap-[18px]">
                  <AdminSectionTitle>
                    ช่องทางติดต่อ{displayItem.legalHold ? " (เก็บไว้ระหว่างระงับ)" : ""}
                  </AdminSectionTitle>
                  {contactEntries.length > 0 ? (
                    contactEntries.map((entry) => (
                      <AdminDetailRowCard
                        key={entry.channel}
                        badge={<Badge tone="gray">{entry.channel}</Badge>}
                        primary={<span className="break-all">{entry.value}</span>}
                        secondary={`บันทึกไว้ตอนลงประกาศ ${formatThaiShortDate(displayItem.publishedAt)}`}
                      />
                    ))
                  ) : (
                    <p className="text-[15px] leading-[22px] text-text-muted">
                      ช่องทางติดต่อถูกล้างแล้วเมื่อประกาศสิ้นสุด
                    </p>
                  )}
                </div>
              ) : null}

              <AdminActionsRow>
                {displayItem.status === "UNDER_REVIEW" ? (
                  <Button
                    variant="secondary"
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
                    disabled={mutating}
                    onClick={() => {
                      setDialogError(null);
                      setRemoveOpen(true);
                    }}
                  >
                    ลบประกาศ
                  </Button>
                ) : null}

                {displayItem.legalHold ? (
                  <Button
                    variant="secondary"
                    disabled={mutating}
                    onClick={() => {
                      setDialogError(null);
                      setReleaseOpen(true);
                    }}
                  >
                    ปลดการระงับ
                  </Button>
                ) : null}

                <Link
                  href={`/admin/users?q=${encodeURIComponent(displayItem.sellerId)}&user=${encodeURIComponent(displayItem.sellerId)}`}
                  className={buttonClasses({ variant: "secondary" })}
                >
                  ดูผู้ขาย
                </Link>

                {!displayItem.legalHold ? (
                  <Button
                    variant="ghost"
                    disabled={mutating}
                    onClick={() => {
                      setDialogError(null);
                      setHoldOpen(true);
                    }}
                  >
                    ระงับไว้เป็นหลักฐาน
                  </Button>
                ) : null}

                <Link
                  href={`/admin/logs?targetId=${encodeURIComponent(displayItem.id)}`}
                  className={buttonClasses({ variant: "ghost" })}
                >
                  ดูบันทึกการใช้งาน
                </Link>
                <Link
                  href={`/admin/takedowns?recordItem=${encodeURIComponent(displayItem.id)}`}
                  className={buttonClasses({ variant: "ghost" })}
                >
                  บันทึกคำขอลบเนื้อหา
                </Link>
                {displayItem.phase === "LIVE" ? (
                  <Link
                    href={`/items/${displayItem.id}`}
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
                stateLabel: adminItemStateWithDate(displayItem),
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
