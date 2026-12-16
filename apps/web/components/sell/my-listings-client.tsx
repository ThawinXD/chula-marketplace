"use client";

import type { Quota, SaleRecord, SellerItem, SellerTab } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Check,
  Clock,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { deleteSaleAction, endListingAction, renewListingAction } from "@/app/me/listings/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ui/listing-image";
import { useToast } from "@/components/ui/toast";
import {
  myListingsErrorCopy,
  PHASE_LABELS,
  REMOVAL_REASON_LABELS,
} from "@/lib/copy/errors";
import {
  formatPriceThb,
  formatThaiDate,
  formatThaiShortDate,
  formatTimeUntilThai,
} from "@/lib/format";
import { splitEnded } from "@/lib/sales-history";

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

const TAB_ITEMS: Array<{ key: SellerTab; label: string }> = [
  { key: "live", label: "แสดงอยู่" },
  { key: "expired", label: "หมดอายุ" },
  { key: "ended", label: "สิ้นสุด" },
];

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

  // Ended tab (Figma 4.9, 4.21): the sales history, then the other ended listings.
  const { sold, closed } =
    activeTab === "ended" ? splitEnded(items, sales) : { sold: [], closed: items };
  const listItems = activeTab === "ended" ? closed : items;

  const atOrOverLimit = quota.live >= quota.max;
  const overLoweredLimit = quota.live > quota.max;

  function handleRenew(item: SellerItem) {
    setErrorBanner(null);
    setActionItemId(item.id);
    startTransition(async () => {
      const res = await renewListingAction(item.id);
      setActionItemId(null);
      if (res.ok) {
        showToast(`ต่ออายุแล้ว แสดงถึง ${formatThaiShortDate(res.expiresAt)}`);
        router.refresh();
        return;
      }
      if (res.code === "UNAUTHENTICATED") {
        router.push("/login?error=UNAUTHENTICATED&next=/me/listings?tab=expired");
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
      const res = await endListingAction(item.id, outcome);
      setActionItemId(null);
      setConfirmSoldItem(null);
      setConfirmDeleteItem(null);

      if (res.ok) {
        showToast(outcome === "SOLD" ? "ทำเครื่องหมายขายแล้ว" : "ลบประกาศแล้ว");
        router.refresh();
        return;
      }
      if (res.code === "UNAUTHENTICATED") {
        router.push("/login?error=UNAUTHENTICATED&next=/me/listings");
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
      const res = await deleteSaleAction(sale.id);
      setActionItemId(null);
      setConfirmDeleteSale(null);

      if (res.ok) {
        showToast("ลบออกจากประวัติแล้ว");
        router.refresh();
        return;
      }
      if (res.code === "UNAUTHENTICATED") {
        router.push("/login?error=UNAUTHENTICATED&next=/me/listings?tab=ended");
        return;
      }
      setErrorBanner(myListingsErrorCopy(res.code, { action: "end" }));
    });
  }

  return (
    <div
      className={
        embedded
          ? "flex w-full max-w-[820px] flex-col gap-5"
          : "mx-auto flex w-full max-w-[960px] flex-col gap-5 px-4 pt-5 md:px-6 md:pt-8"
      }
    >
      {/* Header + quota + sell CTA */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[20px] leading-[30px] font-semibold text-text md:text-[26px] md:leading-[36px] md:font-bold">
            ประกาศของฉัน
          </h1>
          <div className="mt-1 flex items-center gap-2">
            <Badge tone={atOrOverLimit ? "amber" : "green"}>
              {quota.live < quota.max
                ? `${quota.live} / ${quota.max} · ลงขายเพิ่มได้อีก ${quota.max - quota.live} รายการ`
                : `กำลังแสดง ${quota.live} / ${quota.max} รายการ`}
            </Badge>
          </div>
        </div>

        <Link
          href="/sell"
          className={buttonClasses({
            variant: "primary",
            size: "sm",
            className: isOffline ? "opacity-45 pointer-events-none" : "",
          })}
          aria-disabled={isOffline || undefined}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>ลงขาย</span>
        </Link>
      </div>

      {/* Over lowered limit banner (Figma 4.11 & 4.23) */}
      {overLoweredLimit ? (
        <div className="flex items-start gap-2.5 rounded-[14px] bg-warning-soft px-4 py-3 text-[13px] leading-[20px] text-warning md:text-[15px] md:leading-[22px]">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>
            จำนวนประกาศสูงสุดถูกปรับเป็น {quota.max} รายการ ประกาศที่แสดงอยู่เดิมจะยังคงอยู่จนกว่าจะสิ้นสุด
            คุณจะลงขายใหม่หรือต่ออายุได้เมื่อมีประกาศที่แสดงอยู่น้อยกว่า {quota.max} รายการ
          </p>
        </div>
      ) : null}

      {/* Tabs */}
      <div
        role="tablist"
        aria-label="สถานะประกาศของฉัน"
        className="flex gap-1 border-b border-border"
      >
        {TAB_ITEMS.map((tab) => {
          const selected = tab.key === activeTab;
          const count = tabCounts?.[tab.key] ?? (selected ? items.length : undefined);
          return (
            <Link
              key={tab.key}
              role="tab"
              aria-selected={selected}
              href={`/me/listings?tab=${tab.key}`}
              className={[
                "relative px-4 py-2.5 text-[14px] leading-[20px] font-semibold transition-colors md:text-[15px] md:leading-[24px]",
                selected ? "text-primary" : "text-text-muted hover:text-text",
              ].join(" ")}
            >
              {count !== undefined ? `${tab.label} (${count})` : tab.label}
              {selected ? (
                <span className="absolute inset-x-0 bottom-0 h-0.5 bg-primary" />
              ) : null}
            </Link>
          );
        })}
      </div>

      {/* Action error banner */}
      {errorBanner ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-4 py-3 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <p>{errorBanner}</p>
        </div>
      ) : null}

      {/* Ended tab, sales history (Figma 4.9, 4.21): title, price and sold date only */}
      {activeTab === "ended" && sold.length > 0 ? (
        <section aria-labelledby="sold-history-heading" className="flex flex-col gap-2">
          <div>
            <h2
              id="sold-history-heading"
              className="text-[15px] leading-[24px] font-medium text-text"
            >
              ขายแล้ว ({sold.length})
            </h2>
            <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
              ประวัติการขาย เก็บแค่ชื่อ ราคา และวันที่ขาย จนกว่าคุณจะลบ
            </p>
          </div>
          <ul className="overflow-hidden rounded-[14px] border border-border bg-surface divide-y divide-border">
            {sold.map((sale) => (
              <li key={sale.id} className="flex min-w-0 items-center gap-3 py-3 pr-2 pl-4 md:px-5">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-row md:items-center md:gap-4">
                  <p className="min-w-0 truncate text-[14px] leading-[20px] font-medium text-text md:flex-1 md:text-[16px] md:leading-[24px]">
                    {sale.title}
                  </p>
                  <p className="flex items-baseline gap-1.5 md:contents">
                    <span className="text-[16px] leading-[24px] font-bold text-primary md:w-[120px]">
                      {formatPriceThb(sale.priceThb)}
                    </span>
                    <span className="text-[12px] leading-[18px] text-text-muted md:w-[220px] md:text-[15px] md:leading-[22px]">
                      <span className="md:hidden">· </span>ขายเมื่อ {formatThaiDate(sale.soldAt)}
                    </span>
                  </p>
                </div>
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
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {activeTab === "ended" && sold.length > 0 && closed.length > 0 ? (
        <div className="pt-2">
          <h2 className="text-[15px] leading-[24px] font-medium text-text">ปิดแล้ว ({closed.length})</h2>
          <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
            ไม่มีรูปและช่องทางติดต่อแล้ว ระบบจะลบออกหลัง 90 วัน
          </p>
        </div>
      ) : null}

      {/* Empty states (Figma 4.14) */}
      {listItems.length === 0 && sold.length > 0 ? null : listItems.length === 0 ? (
        activeTab === "live" ? (
          <div className="flex flex-col items-center rounded-[16px] border border-border bg-surface px-6 py-12 text-center">
            <h2 className="text-[17px] leading-[26px] font-semibold text-text">
              ยังไม่มีประกาศที่กำลังแสดง
            </h2>
            <p className="mt-1 text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
              เริ่มต้นส่งต่อของที่ไม่ได้ใช้ให้เพื่อนในหอได้ทันที ไม่มีค่าธรรมเนียม
            </p>
            <div className="mt-5">
              <Link href="/sell" className={buttonClasses({ variant: "primary", size: "lg" })}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>ลงประกาศแรกของคุณ</span>
              </Link>
            </div>
          </div>
        ) : (
          <div className="rounded-[16px] border border-border bg-surface px-6 py-10 text-center text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            {activeTab === "expired"
              ? "ไม่มีประกาศที่หมดอายุ"
              : "ประกาศที่ขายแล้วจะเก็บเป็นประวัติการขายที่นี่ ส่วนประกาศที่ปิดแล้วอยู่ที่นี่ 90 วัน"}
          </div>
        )
      ) : (
        <div className="flex flex-col gap-3">
          {listItems.map((item, idx) => {
            const busy = pending && actionItemId === item.id;
            const isUnderReview = item.phase === "UNDER_REVIEW";
            // Past the renewal window: the photos are about to be deleted and nothing can be done.
            const isDueForPurge = item.phase === "DUE_FOR_PURGE";
            const canRenew =
              item.phase === "GRACE" && !atOrOverLimit && !isOffline;

            return (
              <article
                key={item.id}
                className={[
                  "flex flex-col gap-4 rounded-[16px] border border-border bg-surface p-4 sm:flex-row sm:items-start",
                  isDueForPurge ? "opacity-60" : "",
                ].join(" ")}
              >
                <div className="flex min-w-0 gap-3.5 sm:flex-1">
                  <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-[12px] bg-surface-muted sm:h-24 sm:w-24">
                    <ListingImage
                      baseUrl={item.coverImageBaseUrl}
                      alt={item.title}
                      sizes="96px"
                      priority={idx < 4}
                      className="h-full w-full"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.phase === "LIVE" ? (
                        <Badge tone="green">{PHASE_LABELS.LIVE}</Badge>
                      ) : item.phase === "UNDER_REVIEW" ? (
                        <Badge tone="amber">ซ่อนเพื่อรอตรวจสอบ</Badge>
                      ) : item.phase === "GRACE" ? (
                        <Badge tone="amber">{PHASE_LABELS.GRACE}</Badge>
                      ) : isDueForPurge ? (
                        <Badge tone="gray">กำลังลบรูปภาพ</Badge>
                      ) : item.status === "SOLD" ? (
                        <Badge tone="green">ขายแล้ว</Badge>
                      ) : item.status === "REMOVED" ? (
                        <Badge tone="gray">คุณลบประกาศนี้</Badge>
                      ) : item.status === "PURGED" ? (
                        <Badge tone="gray">หมดอายุ ไม่ได้ต่ออายุ</Badge>
                      ) : item.status === "REMOVED_BY_ADMIN" ? (
                        <Badge tone="red">ลบโดยผู้ดูแล</Badge>
                      ) : (
                        <Badge tone="gray">ปิดแล้ว</Badge>
                      )}
                    </div>

                    {item.phase === "LIVE" ? (
                      <Link
                        href={`/items/${item.id}`}
                        className="mt-1 line-clamp-2 wrap-anywhere block text-[15px] leading-[22px] font-semibold text-text hover:text-primary transition-colors md:leading-[24px]"
                      >
                        {item.title}
                      </Link>
                    ) : (
                      <h2 className="mt-1 line-clamp-2 wrap-anywhere text-[15px] leading-[22px] font-semibold text-text md:leading-[24px]">
                        {item.title}
                      </h2>
                    )}

                    <p className="mt-0.5 text-[16px] leading-[24px] font-bold text-primary">
                      {formatPriceThb(item.priceThb)}
                    </p>

                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                      {item.phase === "LIVE" ? (
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatTimeUntilThai("หมดอายุใน", item.expiresAt, nowDate)} · แสดงถึง{" "}
                          {formatThaiShortDate(item.expiresAt)}
                        </span>
                      ) : null}
                      {item.phase === "GRACE" && item.graceEndsAt ? (
                        <span className="inline-flex items-center gap-1 text-warning">
                          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                          {formatTimeUntilThai("รูปจะถูกลบใน", item.graceEndsAt, nowDate)}
                        </span>
                      ) : null}
                      {isDueForPurge ? (
                        <span>เลยเวลาต่ออายุแล้ว ลงประกาศใหม่ได้ทุกเมื่อ</span>
                      ) : null}
                      {isUnderReview ? (
                        <span>มีผู้รายงานประกาศนี้ ผู้ดูแลกำลังตรวจสอบ</span>
                      ) : null}
                      {item.phase === "ENDED" && item.endedAt ? (
                        <span>
                          {item.status === "SOLD" ? "ขายเมื่อ " : "สิ้นสุดเมื่อ "}
                          {formatThaiShortDate(item.endedAt)}
                        </span>
                      ) : null}
                    </div>

                    {item.status === "REMOVED_BY_ADMIN" && item.removalReason ? (
                      <p className="mt-1.5 text-[12px] leading-[18px] text-danger md:text-[15px] md:leading-[22px]">
                        {REMOVAL_REASON_LABELS[item.removalReason]}
                      </p>
                    ) : null}
                  </div>
                </div>

                {/* Actions */}
                {activeTab === "live" ? (
                  <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3 sm:border-t-0 sm:pt-0">
                    {!isUnderReview ? (
                      <Link
                        href={`/items/${item.id}/edit`}
                        className={buttonClasses({
                          variant: "secondary",
                          size: "sm",
                          className: isOffline ? "opacity-45 pointer-events-none" : "",
                        })}
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>แก้ไข</span>
                      </Link>
                    ) : null}
                    {!isUnderReview ? (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={isOffline || busy}
                        onClick={() => setConfirmSoldItem(item)}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>ขายแล้ว</span>
                      </Button>
                    ) : null}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-danger hover:bg-danger-soft"
                      disabled={isOffline || busy}
                      onClick={() => setConfirmDeleteItem(item)}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{isUnderReview ? "ลบประกาศ" : "ลบ"}</span>
                    </Button>
                  </div>
                ) : activeTab === "expired" && !isDueForPurge ? (
                  <div className="flex flex-col items-stretch gap-1.5 border-t border-border pt-3 sm:items-end sm:border-t-0 sm:pt-0">
                    <div className="flex items-center gap-2">
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={!canRenew || busy}
                        loading={busy}
                        onClick={() => handleRenew(item)}
                      >
                        <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>ต่ออายุ 14 วัน</span>
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-danger hover:bg-danger-soft"
                        disabled={isOffline || busy}
                        onClick={() => setConfirmDeleteItem(item)}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>ลบ</span>
                      </Button>
                    </div>
                    {item.phase === "GRACE" && atOrOverLimit ? (
                      <p className="text-[12px] leading-[18px] text-warning md:text-[15px] md:leading-[22px]">
                        ปิดประกาศที่ขายแล้วก่อน จึงต่ออายุได้
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      {/* Confirm Mark Sold (Figma 4.7, 4.19) */}
      <ConfirmDialog
        open={Boolean(confirmSoldItem)}
        onClose={() => setConfirmSoldItem(null)}
        onConfirm={() => confirmSoldItem && handleEnd(confirmSoldItem, "SOLD")}
        title="ทำเครื่องหมายว่าขายแล้ว?"
        description={
          confirmSoldItem
            ? `“${confirmSoldItem.title}” จะถูกซ่อนจากตลาดทันที รูปภาพและช่องทางติดต่อจะถูกลบถาวร ย้อนกลับไม่ได้`
            : ""
        }
        confirmLabel="ขายแล้ว"
        variant="primary"
        loading={pending}
      />

      {/* Confirm removing a sale from the history (My listings action copy) */}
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
      />

      {/* Confirm Delete Listing (My listings action copy) */}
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
