"use client";

import {
  LIMITS,
  type Quota,
  type SaleRecord,
  type SellerItem,
  type SellerTab,
} from "@chula-marketplace/shared";
import { AlertTriangle, Check, Clock, Plus, Tag, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { deleteSaleAction, endListingAction, renewListingAction } from "@/app/me/listings/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ui/listing-image";
import { useToast } from "@/components/ui/toast";
import { myListingsErrorCopy, PHASE_LABELS, removalReasonLabel } from "@/lib/copy/errors";
import { formatPriceThb, formatThaiDate, formatThaiShortDate, formatTimeUntilThai } from "@/lib/format";
import { clearHeaderProfile } from "@/lib/header-profile";
import { runSafeAction } from "@/lib/safe-action";
import { invalidateSearchSuggestions } from "@/lib/search-suggestions-client";
import { splitEnded } from "@/lib/sales-history";
import { QuotaCard } from "./quota-card";

export interface MyListingsClientProps {
  activeTab: SellerTab;
  items: SellerItem[];
  /** The seller's sales history for the Ended tab; null if it couldn't be loaded. */
  sales?: SaleRecord[] | null;
  quota: Quota;
  tabCounts?: Partial<Record<SellerTab, number>>;
  nowIso: string;
  embedded?: boolean;
}

const MY_LISTINGS_TABS: ReadonlyArray<{ key: SellerTab; label: string }> = [
  { key: "live", label: "แสดงอยู่" },
  { key: "expired", label: "หมดอายุ" },
  { key: "ended", label: "สิ้นสุด" },
];

/** Tab bar: equal thirds on mobile, text-width tabs on desktop. Shared with the loading skeleton. */
export function MyListingsTabs({
  activeTab,
  counts,
}: {
  activeTab: SellerTab;
  counts?: Partial<Record<SellerTab, number>>;
}) {
  return (
    <div
      role="tablist"
      aria-label="สถานะประกาศของฉัน"
      className="grid grid-cols-3 border-b border-border md:flex md:gap-7"
    >
      {MY_LISTINGS_TABS.map((tab) => {
        const selected = tab.key === activeTab;
        const count = counts?.[tab.key];
        return (
          <Link
            key={tab.key}
            role="tab"
            aria-selected={selected}
            href={`/me/listings?tab=${tab.key}`}
            className={[
              "relative px-1 py-3 text-center text-[13px] leading-[18px] font-medium transition-colors md:px-0 md:pt-1 md:pb-3 md:text-left md:text-[15px] md:leading-[24px]",
              selected ? "text-primary" : "text-text-muted hover:text-text md:font-normal",
            ].join(" ")}
          >
            {count !== undefined ? `${tab.label} (${count})` : tab.label}
            {selected ? <span className="absolute inset-x-0 -bottom-px h-0.5 bg-primary" /> : null}
          </Link>
        );
      })}
    </div>
  );
}

/** "ประกาศของฉัน" and the "+ ลงขาย" button. Shared with the loading skeleton. */
export function MyListingsHeader({ disabled = false }: { disabled?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 md:-order-1">
      <h1 className="text-[20px] leading-[30px] font-semibold text-text md:text-[26px] md:leading-[36px] md:font-bold">
        ประกาศของฉัน
      </h1>
      <Link
        href="/sell"
        className={buttonClasses({
          variant: "primary",
          size: "sm",
          className: [
            "md:h-12 md:rounded-[12px] md:px-5 md:font-semibold",
            disabled ? "opacity-45 pointer-events-none" : "",
          ].join(" "),
        })}
        aria-disabled={disabled || undefined}
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        <span>ลงขาย</span>
      </Link>
    </div>
  );
}

function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft p-3 text-[13px] leading-[20px] text-text md:px-3.5 md:text-[15px] md:leading-[22px]">
      <AlertTriangle
        className="h-5 w-5 shrink-0 text-warning md:h-[18px] md:w-[18px] md:mt-0.5"
        aria-hidden="true"
      />
      <p>{children}</p>
    </div>
  );
}

/** "1 สัปดาห์ที่แล้ว": how long ago a closed listing ended. */
function endedAgoThai(iso: string, now: Date): string {
  const ms = now.getTime() - Date.parse(iso);
  if (Number.isNaN(ms)) return "";
  const days = Math.floor(Math.max(0, ms) / 86_400_000);
  if (days < 1) return "วันนี้";
  if (days < 7) return `${days} วันที่แล้ว`;
  if (days < 30) return `${Math.floor(days / 7)} สัปดาห์ที่แล้ว`;
  return `${Math.floor(days / 30)} เดือนที่แล้ว`;
}

function removalReasonThai(item: SellerItem): string | null {
  if (!item.removalReason) return null;
  return `เหตุผล: ${removalReasonLabel(item.removalReason)}`;
}

function closedBadge(item: SellerItem): { tone: BadgeTone; label: string } {
  switch (item.status) {
    case "REMOVED":
      return { tone: "gray", label: "คุณลบประกาศนี้" };
    case "PURGED":
      return { tone: "gray", label: "หมดอายุ ไม่ได้ต่ออายุ" };
    case "REMOVED_BY_ADMIN":
      return { tone: "red", label: "ลบโดยผู้ดูแล" };
    case "SOLD":
      return { tone: "green", label: "ขายแล้ว" };
    default:
      return { tone: "gray", label: "ปิดแล้ว" };
  }
}

// One grid for both sizes: a card on mobile, a table row on desktop. The desktop columns are
// photo + title/price, status, and actions (the end date on the Ended tab); the first column is
// 60 px so that the 64 px photo sits 12 px from the title across the 16 px gap.
// The two middle rows are `max-content`, not `auto`: the clamped title hides its overflow, so an
// `auto` row would count it as 0 px and make the table row too tall.
const ROW_DESKTOP_GRID = "md:grid-cols-[60px_minmax(0,1fr)_180px_230px] md:gap-x-4";

export function MyListingsClient({
  activeTab,
  items,
  sales = null,
  quota,
  tabCounts,
  nowIso,
  embedded = false,
}: MyListingsClientProps) {
  const nowDate = new Date(nowIso);
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();

  const [pending, startTransition] = useTransition();
  const [actionItemId, setActionItemId] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [confirmSoldItem, setConfirmSoldItem] = useState<SellerItem | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<SellerItem | null>(null);
  const [confirmDeleteSale, setConfirmDeleteSale] = useState<SaleRecord | null>(null);

  // Ended tab: the sales history, then the other ended listings.
  const { sold, closed } =
    activeTab === "ended" ? splitEnded(items, sales) : { sold: [], closed: items };
  const listItems = activeTab === "ended" ? closed : items;

  const atOrOverLimit = quota.live >= quota.max;
  const overLoweredLimit = quota.live > quota.max;
  const counts: Partial<Record<SellerTab, number>> = {
    ...tabCounts,
    [activeTab]: tabCounts?.[activeTab] ?? items.length,
  };
  // Mobile shows the counter on the Live tab, and on the others only when it explains something
  // (renewing is blocked). Desktop always shows it above the tabs.
  const quotaOnMobile = activeTab === "live" || atOrOverLimit;
  const graceDays = Math.round(LIMITS.graceHours / 24);

  function handleAuthFailure(code: string, returnPath: string): boolean {
    if (code === "UNAUTHENTICATED") {
      clearHeaderProfile();
      router.push(`/login?error=UNAUTHENTICATED&next=${encodeURIComponent(returnPath)}`);
      return true;
    }
    if (code === "POLICY_ACK_REQUIRED") {
      router.push(`/welcome?next=${encodeURIComponent(returnPath)}`);
      return true;
    }
    return false;
  }

  function handleRenew(item: SellerItem) {
    setErrorBanner(null);
    setActionItemId(item.id);
    startTransition(async () => {
      const res = await runSafeAction(() => renewListingAction(item.id));
      setActionItemId(null);
      if (res.ok) {
        invalidateSearchSuggestions();
        showToast(`ต่ออายุแล้ว แสดงถึง ${formatThaiShortDate(res.expiresAt)}`);
        router.refresh();
        return;
      }
      if (handleAuthFailure(res.code, "/me/listings?tab=expired")) {
        return;
      }
      setErrorBanner(
        myListingsErrorCopy(res.code, {
          retryAfterSec: res.retryAfterSec,
          max: res.quota?.max ?? quota.max,
          action: "renew",
        }),
      );
      router.refresh();
    });
  }

  function handleEnd(item: SellerItem, outcome: "SOLD" | "REMOVED") {
    setErrorBanner(null);
    setActionItemId(item.id);
    startTransition(async () => {
      const res = await runSafeAction(() => endListingAction(item.id, outcome));
      setActionItemId(null);
      setConfirmSoldItem(null);
      setConfirmDeleteItem(null);

      if (res.ok) {
        invalidateSearchSuggestions();
        showToast(outcome === "SOLD" ? "ทำเครื่องหมายขายแล้ว" : "ลบประกาศแล้ว");
        router.refresh();
        return;
      }
      if (handleAuthFailure(res.code, "/me/listings")) {
        return;
      }
      setErrorBanner(myListingsErrorCopy(res.code, { action: "end" }));
      router.refresh();
    });
  }

  function handleDeleteSale(sale: SaleRecord) {
    setErrorBanner(null);
    setActionItemId(sale.id);
    startTransition(async () => {
      const res = await runSafeAction(() => deleteSaleAction(sale.id));
      setActionItemId(null);
      setConfirmDeleteSale(null);

      if (res.ok) {
        showToast("ลบออกจากประวัติแล้ว");
        router.refresh();
        return;
      }
      if (handleAuthFailure(res.code, "/me/listings?tab=ended")) {
        return;
      }
      setErrorBanner(myListingsErrorCopy(res.code, { action: "end" }));
    });
  }

  function renderRow(item: SellerItem, idx: number) {
    const busy = pending && actionItemId === item.id;
    const isLive = item.phase === "LIVE";
    const isUnderReview = item.phase === "UNDER_REVIEW";
    const isGrace = item.phase === "GRACE";
    // Past the renewal window: the photos are about to be deleted and nothing can be done.
    const isDueForPurge = item.phase === "DUE_FOR_PURGE";
    const isClosed = item.phase === "ENDED";
    const faded = isDueForPurge || isClosed;
    const canRenew = isGrace && !atOrOverLimit && !isOffline;
    const renewBlocked = isGrace && atOrOverLimit;

    // Mobile: closed rows put the badge beside the price, so they use a third column.
    const mobileGrid = isClosed
      ? "grid-cols-[64px_auto_minmax(0,1fr)]"
      : "grid-cols-[72px_minmax(0,1fr)]";
    const textSpan = isClosed ? "col-span-2 md:col-span-1" : "";

    let badge: { tone: BadgeTone; label: string; mobile: boolean } | null = null;
    if (isLive) badge = { tone: "green", label: PHASE_LABELS.LIVE, mobile: false };
    else if (isUnderReview) badge = { tone: "amber", label: "ซ่อนเพื่อรอตรวจสอบ", mobile: true };
    else if (isGrace) badge = { tone: "amber", label: "หมดอายุ", mobile: false };
    else if (isDueForPurge) badge = { tone: "gray", label: "กำลังลบรูปภาพ", mobile: true };
    else badge = { ...closedBadge(item), mobile: true };

    let note: ReactNode = null;
    const endedAgo = isClosed && item.endedAt ? endedAgoThai(item.endedAt, nowDate) : "";
    if (isLive) {
      note = (
        <span className="inline-flex items-center gap-1 text-text-muted">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {formatTimeUntilThai("หมดอายุใน", item.expiresAt, nowDate)}
        </span>
      );
    } else if (isGrace && item.graceEndsAt) {
      note = (
        <span className="inline-flex items-center gap-1 text-danger">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          {formatTimeUntilThai("รูปจะถูกลบใน", item.graceEndsAt, nowDate)}
        </span>
      );
    } else if (isUnderReview) {
      note = <span className="text-text-muted">มีผู้รายงานประกาศนี้ ผู้ดูแลกำลังตรวจสอบ</span>;
    } else if (isDueForPurge) {
      note = (
        <span className="text-text-muted">
          เลยเวลาต่ออายุแล้ว<span className="md:hidden"> ลงประกาศใหม่ได้ทุกเมื่อ</span>
        </span>
      );
    } else if (isClosed) {
      const reason = item.status === "REMOVED_BY_ADMIN" ? removalReasonThai(item) : null;
      note = reason ? <span className="text-text-muted md:text-danger">{reason}</span> : null;
    }

    let actions: ReactNode = null;
    if (activeTab === "live" && isLive) {
      actions = (
        <div className="grid grid-cols-3 gap-2 md:flex md:justify-end">
          <Link
            href={`/items/${item.id}/edit`}
            className={buttonClasses({
              variant: "secondary",
              size: "sm",
              className: isOffline ? "opacity-45 pointer-events-none" : "",
            })}
            aria-disabled={isOffline || undefined}
          >
            แก้ไข
          </Link>
          <Button
            variant="secondary"
            size="sm"
            disabled={isOffline || busy}
            onClick={() => setConfirmSoldItem(item)}
          >
            ขายแล้ว
          </Button>
          <Button
            variant="ghost"
            size="sm"
            disabled={isOffline || busy}
            onClick={() => setConfirmDeleteItem(item)}
          >
            ลบ
          </Button>
        </div>
      );
    } else if (isGrace) {
      actions = (
        <div className="flex flex-col gap-3 md:items-end md:gap-1.5">
          <div className="grid grid-cols-2 gap-2 md:flex md:justify-end">
            <Button
              variant="primary"
              size="sm"
              disabled={!canRenew || busy}
              loading={busy}
              onClick={() => handleRenew(item)}
            >
              ต่ออายุ {LIMITS.listingDays} วัน
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={isOffline || busy}
              onClick={() => setConfirmSoldItem(item)}
            >
              ขายแล้ว
            </Button>
          </div>
          {renewBlocked ? (
            <p className="text-[12px] leading-[18px] text-text-muted md:text-right md:text-[15px] md:leading-[22px]">
              ปิดประกาศที่ขายแล้วก่อน จึงต่ออายุได้
            </p>
          ) : null}
        </div>
      );
    } else if (isDueForPurge) {
      actions = (
        <p className="text-right text-[15px] leading-[22px] text-text-muted">
          ลงประกาศใหม่ได้ทุกเมื่อ
        </p>
      );
    }

    return (
      <article
        key={item.id}
        className={[
          "grid gap-x-3 rounded-[14px] border border-border bg-surface p-3",
          mobileGrid,
          "md:grid-rows-[1fr_max-content_max-content_1fr] md:rounded-none md:border-0 md:border-t md:bg-transparent md:px-5 md:py-3.5",
          ROW_DESKTOP_GRID,
        ].join(" ")}
      >
        {/* Photo */}
        <div
          className={[
            "relative col-start-1 row-start-1 row-span-4 self-start overflow-hidden rounded-[10px] bg-surface-muted",
            isClosed ? "h-16 w-16" : "h-[72px] w-[72px]",
            "md:col-start-1 md:row-start-1 md:row-span-4 md:h-16 md:w-16 md:self-center",
            faded ? "opacity-50" : "",
          ].join(" ")}
        >
          <ListingImage
            baseUrl={item.coverImageBaseUrl}
            alt={item.title}
            sizes="72px"
            priority={idx < 4}
            className="h-full w-full"
          />
        </div>

        {/* Title */}
        {isLive ? (
          <Link
            href={`/items/${item.id}`}
            className={[
              "col-start-2 row-start-1 line-clamp-2 wrap-anywhere text-[14px] leading-[20px] font-medium text-text transition-colors hover:text-primary",
              "md:col-start-2 md:row-start-2 md:text-[15px] md:leading-[24px]",
            ].join(" ")}
          >
            {item.title}
          </Link>
        ) : (
          <h2
            className={[
              "col-start-2 row-start-1 line-clamp-2 wrap-anywhere text-[14px] leading-[20px] font-medium",
              textSpan,
              "md:col-start-2 md:row-start-2 md:text-[15px] md:leading-[24px] md:text-text",
              faded ? "text-text-muted" : "text-text",
            ].join(" ")}
          >
            {item.title}
          </h2>
        )}

        {/* Price */}
        <p
          className={[
            "col-start-2 row-start-2 mt-1 text-[16px] leading-[24px] font-bold",
            "md:col-start-2 md:row-start-3 md:mt-0.5",
            faded ? "text-text-muted" : "text-primary",
          ].join(" ")}
        >
          {formatPriceThb(item.priceThb)}
        </p>

        {/* Status badge: beside the price on closed mobile cards, under it on the others */}
        {badge ? (
          <div
            className={[
              isClosed ? "col-start-3 row-start-2 mt-1 ml-2 self-center" : "col-start-2 row-start-3 mt-1",
              badge.mobile ? "flex" : "hidden md:flex",
              "md:col-start-3 md:mt-0 md:ml-0",
              // With no note under it, the badge is centred in the row.
              isClosed && !note
                ? "md:row-start-1 md:row-span-4 md:self-center"
                : "md:row-start-2 md:self-end",
            ].join(" ")}
          >
            <Badge tone={badge.tone}>{badge.label}</Badge>
          </div>
        ) : null}

        {/* Status note */}
        {note ? (
          <p
            className={[
              "col-start-2 row-start-4 mt-1 text-[12px] leading-[18px]",
              textSpan,
              "md:col-start-3 md:row-start-3 md:mt-1.5 md:self-start md:text-[15px] md:leading-[22px]",
            ].join(" ")}
          >
            {note}
          </p>
        ) : null}

        {/* When a closed listing ended: its own column on desktop. A mobile card has room for one
            line, so an admin's reason takes its place there. */}
        {endedAgo ? (
          <p
            className={[
              "col-start-2 row-start-4 mt-1 text-[12px] leading-[18px] text-text-muted",
              textSpan,
              note ? "hidden md:block" : "",
              "md:col-start-4 md:row-start-1 md:row-span-4 md:mt-0 md:self-center md:text-[15px] md:leading-[22px]",
            ].join(" ")}
          >
            {endedAgo}
          </p>
        ) : null}

        {/* Actions */}
        {actions ? (
          <div
            className={[
              "col-span-full row-start-5 mt-3",
              isDueForPurge ? "hidden md:block" : "",
              "md:col-span-1 md:col-start-4 md:row-start-1 md:row-span-4 md:mt-0 md:self-center",
            ].join(" ")}
          >
            {actions}
          </div>
        ) : null}
      </article>
    );
  }

  const quotaBlock = (
    <div
      className={[
        "flex-col gap-3 md:-order-1 md:flex md:gap-5",
        quotaOnMobile ? "flex" : "hidden",
      ].join(" ")}
    >
      <QuotaCard quota={quota} />
      {/* Over a lowered limit */}
      {overLoweredLimit ? (
        <Notice>
          ตอนนี้ลงประกาศพร้อมกันได้ไม่เกิน {quota.max} รายการ
          ประกาศที่แสดงอยู่ยังแสดงต่อจนหมดอายุหรือคุณปิดเอง
        </Notice>
      ) : null}
    </div>
  );

  const groupHead = (title: string, body: string, id?: string) => (
    <div>
      <h2 id={id} className="text-[15px] leading-[24px] font-medium text-text">
        {title}
      </h2>
      <p className="mt-0.5 text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
        {body}
      </p>
    </div>
  );

  return (
    <div
      className={
        embedded
          ? "flex w-full max-w-[820px] flex-col gap-3 md:gap-5"
          : "mx-auto flex w-full max-w-[960px] flex-col gap-3 px-4 pt-5 md:gap-5 md:px-6 md:pt-8"
      }
    >
      <MyListingsHeader disabled={isOffline} />

      <MyListingsTabs activeTab={activeTab} counts={counts} />

      {/* Desktop: above the tabs (order); mobile: under them */}
      {quotaBlock}

      {activeTab === "expired" && !overLoweredLimit && listItems.length > 0 ? (
        <Notice>
          ประกาศที่หมดอายุจะไม่แสดงต่อผู้อื่น ต่ออายุภายใน {graceDays} วัน มิฉะนั้นรูปภาพจะถูกลบถาวร
        </Notice>
      ) : null}

      {/* Action error banner */}
      {errorBanner ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft p-3 text-[13px] leading-[20px] text-text md:px-3.5 md:text-[15px] md:leading-[22px]"
        >
          <AlertTriangle
            className="h-5 w-5 shrink-0 text-warning md:mt-0.5 md:h-[18px] md:w-[18px]"
            aria-hidden="true"
          />
          <p>{errorBanner}</p>
        </div>
      ) : null}

      {/* Ended tab, sales history: title, price and sold date only */}
      {activeTab === "ended" && sold.length > 0 ? (
        <section aria-labelledby="sold-history-heading" className="flex flex-col gap-3 md:gap-5">
          {groupHead(
            `ขายแล้ว (${sold.length})`,
            "ประวัติการขาย เก็บแค่ชื่อ ราคา และวันที่ขาย จนกว่าคุณจะลบ",
            "sold-history-heading",
          )}
          <div className="overflow-hidden rounded-[14px] border border-border bg-surface md:rounded-[16px]">
            <div
              aria-hidden="true"
              className="hidden items-center gap-4 bg-surface-muted px-5 py-2.5 text-[15px] leading-[22px] font-medium text-text-muted md:flex"
            >
              <span className="flex-1">ประกาศ</span>
              <span className="w-[120px]">ราคา</span>
              {/* 150 + 16 + 64 px: the date lines up with the closed table's 230 px date column. */}
              <span className="w-[150px]">วันที่ขาย</span>
              <span className="w-16 text-right">จัดการ</span>
            </div>
            <ul className="divide-y divide-border md:border-t md:border-border">
              {sold.map((sale) => (
                <li
                  key={sale.id}
                  className="flex min-w-0 items-center gap-3 py-3 pr-2 pl-4 md:gap-4 md:px-5"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-4">
                    <p className="min-w-0 truncate text-[14px] leading-[20px] font-medium text-text md:flex-1 md:text-[16px] md:leading-[24px]">
                      {sale.title}
                    </p>
                    <p className="flex items-center gap-1.5 md:contents">
                      <span className="text-[16px] leading-[24px] font-bold text-primary md:w-[120px]">
                        {formatPriceThb(sale.priceThb)}
                      </span>
                      <span className="text-[12px] leading-[18px] text-text-muted md:w-[150px] md:text-[15px] md:leading-[22px]">
                        <span className="md:hidden">· ขายเมื่อ </span>
                        {formatThaiDate(sale.soldAt)}
                      </span>
                    </p>
                  </div>
                  <div className="flex shrink-0 justify-end md:w-16">
                    <button
                      type="button"
                      aria-label={`ลบ “${sale.title}” ออกจากประวัติ`}
                      title="ลบออกจากประวัติ"
                      disabled={isOffline || (pending && actionItemId === sale.id)}
                      onClick={() => setConfirmDeleteSale(sale)}
                      className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-[10px] text-text-subtle transition-colors hover:bg-danger-soft hover:text-danger disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Trash2 className="h-[18px] w-[18px] md:h-5 md:w-5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      {activeTab === "ended" && sold.length > 0 && closed.length > 0 ? (
        <div className="pt-2">
          {groupHead(
            `ปิดแล้ว (${closed.length})`,
            `ไม่มีรูปและช่องทางติดต่อแล้ว ระบบจะลบออกหลัง ${LIMITS.endedRetentionDays} วัน`,
          )}
        </div>
      ) : null}

      {/* Empty states */}
      {listItems.length === 0 && sold.length > 0 ? null : listItems.length === 0 ? (
        activeTab === "live" ? (
          <div className="flex flex-col items-center gap-2.5 px-2 pt-10 pb-6 text-center">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-soft text-primary">
              <Tag className="h-7 w-7" aria-hidden="true" />
            </div>
            <h2 className="text-[20px] leading-[30px] font-semibold text-text">ยังไม่มีประกาศ</h2>
            <p className="text-[15px] leading-[24px] text-text-muted">
              ลงขายของชิ้นแรกได้ในไม่กี่นาที ประกาศแสดง {LIMITS.listingDays} วัน และต่ออายุได้
            </p>
            <Link
              href="/sell"
              className={buttonClasses({
                variant: "primary",
                size: "lg",
                className: isOffline ? "opacity-45 pointer-events-none" : "",
              })}
              aria-disabled={isOffline || undefined}
            >
              ลงขายชิ้นแรก
            </Link>
          </div>
        ) : (
          <p className="px-2 py-10 text-center text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            {activeTab === "expired"
              ? "ไม่มีประกาศที่หมดอายุ"
              : `ประกาศที่ขายแล้วจะเก็บเป็นประวัติการขายที่นี่ ส่วนประกาศที่ปิดแล้วอยู่ที่นี่ ${LIMITS.endedRetentionDays} วัน`}
          </p>
        )
      ) : (
        <div className="flex flex-col gap-3 md:gap-0 md:overflow-hidden md:rounded-[16px] md:border md:border-border md:bg-surface">
          <div
            aria-hidden="true"
            className={[
              "hidden bg-surface-muted px-5 py-2.5 text-[15px] leading-[22px] font-medium text-text-muted md:grid",
              ROW_DESKTOP_GRID,
            ].join(" ")}
          >
            <span className="col-span-2">ประกาศ</span>
            <span>สถานะ</span>
            {activeTab === "ended" ? (
              <span>วันที่ปิด</span>
            ) : (
              <span className="text-right">จัดการ</span>
            )}
          </div>
          {listItems.map(renderRow)}
        </div>
      )}

      {/* Confirm mark sold */}
      <ConfirmDialog
        open={Boolean(confirmSoldItem)}
        onClose={() => setConfirmSoldItem(null)}
        onConfirm={() => confirmSoldItem && handleEnd(confirmSoldItem, "SOLD")}
        title="ทำเครื่องหมายว่าขายแล้ว?"
        description={
          confirmSoldItem
            ? `“${confirmSoldItem.title}” จะถูกซ่อนทันที รูปภาพจะถูกลบถาวร และช่องทางติดต่อจะถูกลบออก ย้อนกลับไม่ได้`
            : ""
        }
        confirmLabel="ยืนยัน ขายแล้ว"
        variant="primary"
        loading={pending}
        layout="featured"
        icon={<Check className="h-6 w-6 md:h-[22px] md:w-[22px]" />}
        iconTone="success"
      />

      {/* Confirm removing a sale from the history */}
      <ConfirmDialog
        open={Boolean(confirmDeleteSale)}
        onClose={() => setConfirmDeleteSale(null)}
        onConfirm={() => confirmDeleteSale && handleDeleteSale(confirmDeleteSale)}
        title="ลบออกจากประวัติการขาย?"
        description={
          confirmDeleteSale
            ? `“${confirmDeleteSale.title}” จะหายจากประวัติการขายของคุณ ย้อนกลับไม่ได้`
            : ""
        }
        confirmLabel="ลบออกจากประวัติ"
        variant="danger"
        loading={pending}
        layout="featured"
        icon={<Trash2 className="h-6 w-6 md:h-[22px] md:w-[22px]" />}
        iconTone="danger"
      />

      {/* Confirm deleting a listing */}
      <ConfirmDialog
        open={Boolean(confirmDeleteItem)}
        onClose={() => setConfirmDeleteItem(null)}
        onConfirm={() => confirmDeleteItem && handleEnd(confirmDeleteItem, "REMOVED")}
        title="ลบประกาศนี้?"
        description={
          confirmDeleteItem
            ? `“${confirmDeleteItem.title}” จะถูกซ่อนทันที รูปภาพจะถูกลบถาวร และช่องทางติดต่อจะถูกลบออก ย้อนกลับไม่ได้ ถ้าขายแล้ว ให้กด “ขายแล้ว” แทน`
            : ""
        }
        confirmLabel="ลบประกาศ"
        variant="danger"
        loading={pending}
        layout="featured"
        icon={<Trash2 className="h-6 w-6 md:h-[22px] md:w-[22px]" />}
        iconTone="danger"
        secondaryAction={
          confirmDeleteItem && confirmDeleteItem.phase === "LIVE" ? (
            <Button
              variant="secondary"
              size="sm"
              fullWidth
              disabled={pending}
              onClick={() => {
                const target = confirmDeleteItem;
                setConfirmDeleteItem(null);
                setConfirmSoldItem(target);
              }}
            >
              เปลี่ยนเป็นทำเครื่องหมาย “ขายแล้ว” แทน
            </Button>
          ) : null
        }
      />
    </div>
  );
}
