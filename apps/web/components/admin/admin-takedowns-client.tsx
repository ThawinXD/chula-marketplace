"use client";

import type {
  AdminLegalHoldRequest,
  MetaResponse,
  TakedownCreateRequest,
  TakedownRejectReason,
  TakedownRequestItem,
} from "@chula-marketplace/shared";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import {
  createAdminTakedownAction,
  decideAdminTakedownAction,
  setAdminLegalHoldAction,
} from "@/app/admin/actions";
import { handleAdminAuthFailure } from "@/components/admin/admin-auth-redirect";
import { runSafeAction } from "@/lib/safe-action";
import { invalidateSearchSuggestions } from "@/lib/search-suggestions-client";
import {
  AdminAuditFooterNote,
  AdminItemStatusBadge,
  AdminTakedownStatusBadge,
} from "@/components/admin/admin-badges";
import { AdminLegalHoldDialog, AdminReleaseHoldDialog } from "@/components/admin/admin-dialogs";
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
  RecordTakedownDialog,
  RejectTakedownDialog,
} from "@/components/admin/admin-takedown-dialogs";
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
  TAKEDOWN_CHANNEL_VIA_LABELS,
  TAKEDOWN_GROUND_LABELS,
  TAKEDOWN_REJECT_REASON_LABELS,
  TAKEDOWN_REQUESTER_LABELS,
  adminErrorCopy,
  adminItemStateWithDate,
  shortHexId,
} from "@/lib/copy/admin";
import {
  formatPriceThb,
  formatThaiShortDate,
  formatThaiShortDateTime,
  formatTimeUntilThai,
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
  const returnPath =
    activeTab === "DECIDED" ? "/admin/takedowns?status=DECIDED" : "/admin/takedowns";

  const [selectedId, setSelectedId] = useState<string | null>(() => takedowns[0]?.id ?? null);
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

  const routeKey = `${activeTab}:${initialRecordItemId ?? ""}`;
  const [prevRouteKey, setPrevRouteKey] = useState(routeKey);
  if (routeKey !== prevRouteKey) {
    setPrevRouteKey(routeKey);
    setSelectedId(takedowns[0]?.id ?? null);
    setBannerError(null);
    setDialogError(null);
    setRecordOpen(Boolean(initialRecordItemId));
    setRecordNowIso(nowIso);
    setRemoveConfirmOpen(false);
    setRejectOpen(false);
    setHoldOpen(false);
    setReleaseOpen(false);
  }

  const activeTakedown = useMemo(
    () => takedowns.find((t) => t.id === selectedId) ?? takedowns[0] ?? null,
    [takedowns, selectedId],
  );

  const nowDate = useMemo(() => new Date(nowIso), [nowIso]);

  // The register carries only the listing's ID and title, so covers and listing details come
  // from each listing's admin detail. The selected request's listing is fetched first.
  const detailIds = useMemo(
    () => [
      ...(activeTakedown ? [activeTakedown.itemId] : []),
      ...takedowns.slice(0, MAX_BACKGROUND_DETAILS).map((t) => t.itemId),
    ],
    [activeTakedown, takedowns],
  );
  const itemDetails = useAdminItemDetails(detailIds, (code) => {
    handleAdminAuthFailure(router, code, returnPath);
  });
  const itemDetail = itemDetails.get(activeTakedown?.itemId);

  function invalidateItem(itemId: string) {
    itemDetails.invalidate(itemId);
  }

  function handleRecordSubmit(body: TakedownCreateRequest) {
    setDialogError(null);
    setBannerError(null);
    startTransition(async () => {
      const res = await runSafeAction(() => createAdminTakedownAction(body));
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
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setRecordOpen(false);
        return;
      }
      const fieldMap =
        res.details?.fields && typeof res.details.fields === "object"
          ? (res.details.fields as Record<string, unknown>)
          : undefined;
      if (
        res.code === "VALIDATION_FAILED" &&
        (res.details?.field === "reference" || Boolean(fieldMap?.reference))
      ) {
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
      const res = await runSafeAction(() =>
        decideAdminTakedownAction(td.id, td.itemId, { decision: "REMOVE" }),
      );
      if (res.ok) {
        invalidateSearchSuggestions();
        setRemoveConfirmOpen(false);
        invalidateItem(td.itemId);
        showToast(`ลบประกาศตามคำขอ ${td.code} แล้ว`);
        router.refresh();
        return;
      }
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setRemoveConfirmOpen(false);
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
      const res = await runSafeAction(() =>
        decideAdminTakedownAction(td.id, td.itemId, {
          decision: "REJECT",
          rejectReason,
        }),
      );
      if (res.ok) {
        setRejectOpen(false);
        showToast(`ปฏิเสธคำขอ ${td.code} แล้ว`);
        router.refresh();
        return;
      }
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setRejectOpen(false);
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
      const res = await runSafeAction(() => setAdminLegalHoldAction(targetItemId, body));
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
      if (handleAdminAuthFailure(router, res.code, returnPath)) {
        setHoldOpen(false);
        setReleaseOpen(false);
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
            <AdminListPanel>
              {takedowns.map((td) => {
                const detail = itemDetails.get(td.itemId);
                return (
                  <AdminListRow
                    key={td.id}
                    selected={activeTakedown?.id === td.id}
                    onClick={() => {
                      setSelectedId(td.id);
                      setBannerError(null);
                    }}
                    media={
                      <ListingImage
                        baseUrl={detail?.coverImageBaseUrl ?? ""}
                        alt={td.itemTitle}
                        sizes="48px"
                        className="h-12 w-12 shrink-0 rounded-[8px]"
                      />
                    }
                    title={`${td.code} · ${TAKEDOWN_GROUND_LABELS[td.grounds]}`}
                    subtitle={`${TAKEDOWN_REQUESTER_LABELS[td.requester]} · ได้รับ ${formatThaiShortDate(td.receivedAt)} ${TAKEDOWN_CHANNEL_VIA_LABELS[td.channel]}`}
                    status={<AdminTakedownStatusBadge status={td.status} />}
                  />
                );
              })}
            </AdminListPanel>
          }
          detail={
            activeTakedown ? (
              <AdminDetailPanel>
                <AdminDetailHero
                  media={
                    <ListingImage
                      baseUrl={itemDetail?.coverImageBaseUrl ?? ""}
                      alt={activeTakedown.itemTitle}
                      sizes="112px"
                      className="h-28 w-28 shrink-0 rounded-[12px]"
                    />
                  }
                  badges={
                    <>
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
                    </>
                  }
                  title={itemDetail?.title ?? activeTakedown.itemTitle}
                  price={itemDetail ? formatPriceThb(itemDetail.priceThb) : undefined}
                  meta={
                    itemDetail
                      ? [
                          `ผู้ขาย ${itemDetail.sellerName ?? `ผู้ใช้ ${shortHexId(itemDetail.sellerId)}`}`,
                          `ลงประกาศ ${formatThaiShortDate(itemDetail.publishedAt)}`,
                          itemDetail.endedAt
                            ? adminItemStateWithDate(itemDetail)
                            : formatTimeUntilThai("หมดอายุใน", itemDetail.expiresAt, nowDate),
                        ].join(" · ")
                      : `ประกาศ ${shortHexId(activeTakedown.itemId)}`
                  }
                />

                <AdminDivider />

                <div className="flex flex-col gap-[18px]">
                  <AdminSectionTitle>คำขอ {activeTakedown.code}</AdminSectionTitle>

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">เหตุ</Badge>}
                    primary={TAKEDOWN_GROUND_LABELS[activeTakedown.grounds]}
                    secondary="ตามที่ผู้ยื่นระบุ"
                  />

                  <AdminDetailRowCard
                    badge={<Badge tone="gray">ผู้ยื่น</Badge>}
                    primary={`${TAKEDOWN_REQUESTER_LABELS[activeTakedown.requester]} · ${TAKEDOWN_CHANNEL_VIA_LABELS[activeTakedown.channel]} · ได้รับ ${formatThaiShortDateTime(activeTakedown.receivedAt)}`}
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

                <AdminActionsRow>
                  {activeTakedown.status === "PENDING" ? (
                    <>
                      <Button
                        variant="danger"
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
                            variant="ghost"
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
                    </>
                  ) : null}
                  {itemDetail ? (
                    <Link
                      href={`/admin/items?q=${encodeURIComponent(itemDetail.id)}&item=${encodeURIComponent(itemDetail.id)}`}
                      className={buttonClasses({ variant: "ghost" })}
                    >
                      ดูข้อมูลประกาศ
                    </Link>
                  ) : null}
                  <Link
                    href={`/admin/logs?targetId=${encodeURIComponent(activeTakedown.id)}`}
                    className={buttonClasses({ variant: "ghost" })}
                  >
                    ดูบันทึกการใช้งาน
                  </Link>
                </AdminActionsRow>

                <AdminAuditFooterNote />
              </AdminDetailPanel>
            ) : (
              <AdminDetailEmpty />
            )
          }
        />
      )}

      <RecordTakedownDialog
        key={initialRecordItemId ?? "manual"}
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
                stateLabel: adminItemStateWithDate(itemDetail),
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
