"use client";

import {
  codePointLength,
  hasDisallowedTakedownPii,
  LIMITS,
  TAKEDOWN_CHANNELS,
  TAKEDOWN_GROUNDS,
  TAKEDOWN_REJECT_REASONS,
  TAKEDOWN_REQUESTERS,
  type AdminItemDetail,
  type TakedownChannel,
  type TakedownCreateRequest,
  type TakedownGrounds,
  type TakedownRejectReason,
  type TakedownRequester,
} from "@chula-marketplace/shared";
import { useEffect, useId, useState } from "react";
import { fetchAdminItemDetailAction } from "@/app/admin/actions";
import {
  AdminDialog,
  AdminDialogError,
  AdminDialogFooter,
  AdminDialogSummary,
} from "@/components/admin/admin-dialog-parts";
import { Button } from "@/components/ui/button";
import { ListingImage } from "@/components/ui/listing-image";
import { Select, type SelectOption } from "@/components/ui/select";
import { TextField } from "@/components/ui/text-field";
import {
  TAKEDOWN_CHANNEL_LABELS,
  TAKEDOWN_GROUND_LABELS,
  TAKEDOWN_REJECT_REASON_LABELS,
  TAKEDOWN_REQUESTER_LABELS,
  adminErrorCopy,
  adminItemStatusLabel,
  extractItemIdFromInput,
  shortHexId,
} from "@/lib/copy/admin";
import { formatPriceThb, fromIctDateTimeInput, toIctDateTimeInput } from "@/lib/format";
import { runSafeAction } from "@/lib/safe-action";

export function RecordTakedownDialog({
  open,
  onClose,
  initialItemInput = "",
  defaultReceivedAtIso,
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  initialItemInput?: string;
  defaultReceivedAtIso: string;
  loading: boolean;
  error: string | null;
  onSubmit: (body: TakedownCreateRequest) => void;
}) {
  const itemInputId = useId();
  const receivedInputId = useId();
  const refInputId = useId();

  const [itemInput, setItemInput] = useState(initialItemInput);
  const [channel, setChannel] = useState<TakedownChannel>("EMAIL");
  const [requester, setRequester] = useState<TakedownRequester>("RIGHTS_HOLDER");
  const [receivedAtInput, setReceivedAtInput] = useState("");
  const [grounds, setGrounds] = useState<TakedownGrounds>("IP_INFRINGEMENT");
  const [reference, setReference] = useState("");
  const [fieldError, setFieldError] = useState<{ item?: string; receivedAt?: string; reference?: string }>({});

  const [previewState, setPreviewState] = useState<{
    itemId: string;
    status: "found" | "not_found";
    item: AdminItemDetail | null;
  } | null>(null);

  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) {
    setWasOpen(true);
    setItemInput(initialItemInput);
    setChannel("EMAIL");
    setRequester("RIGHTS_HOLDER");
    setReceivedAtInput(toIctDateTimeInput(defaultReceivedAtIso));
    setGrounds("IP_INFRINGEMENT");
    setReference("");
    setFieldError({});
    setPreviewState(null);
  } else if (!open && wasOpen) {
    setWasOpen(false);
  }

  const parsedItemId = extractItemIdFromInput(itemInput);

  useEffect(() => {
    if (!open || !parsedItemId) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      void runSafeAction(() => fetchAdminItemDetailAction(parsedItemId)).then((res) => {
        if (cancelled) return;
        setPreviewState({
          itemId: parsedItemId,
          status: res.ok ? "found" : "not_found",
          item: res.ok ? res.data : null,
        });
      });
    }, 200);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, parsedItemId]);

  const previewStatus: "idle" | "loading" | "found" | "not_found" = !parsedItemId
    ? "idle"
    : previewState?.itemId === parsedItemId
      ? previewState.status
      : "loading";
  const previewItem =
    previewState?.itemId === parsedItemId && previewState.status === "found"
      ? previewState.item
      : null;

  const channelOptions: SelectOption[] = TAKEDOWN_CHANNELS.map((c) => ({
    value: c,
    label: TAKEDOWN_CHANNEL_LABELS[c],
  }));
  const requesterOptions: SelectOption[] = TAKEDOWN_REQUESTERS.map((r) => ({
    value: r,
    label: TAKEDOWN_REQUESTER_LABELS[r],
  }));
  const groundsOptions: SelectOption[] = TAKEDOWN_GROUNDS.map((g) => ({
    value: g,
    label: TAKEDOWN_GROUND_LABELS[g],
  }));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nextErrors: { item?: string; receivedAt?: string; reference?: string } = {};

    if (!parsedItemId) {
      nextErrors.item = "วางลิงก์ประกาศ (/items/...) หรือรหัส UUID ของประกาศ";
    }

    const receivedIso = fromIctDateTimeInput(receivedAtInput);
    if (!receivedIso) {
      nextErrors.receivedAt = "เลือกวันที่และเวลาที่ได้รับคำขอ";
    }

    const trimmedRef = reference.trim();
    const refLen = codePointLength(trimmedRef);
    if (refLen === 0 || refLen > LIMITS.takedownReferenceMaxChars) {
      nextErrors.reference = `ใส่เลขอ้างอิง 1–${LIMITS.takedownReferenceMaxChars} ตัวอักษร`;
    } else if (hasDisallowedTakedownPii(trimmedRef)) {
      nextErrors.reference = adminErrorCopy("VALIDATION_FAILED", "takedown_reference");
    }

    setFieldError(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !parsedItemId || !receivedIso) {
      return;
    }

    onSubmit({
      itemId: parsedItemId,
      receivedAt: receivedIso,
      channel,
      requester,
      grounds,
      reference: trimmedRef,
    });
  }

  return (
    <AdminDialog open={open} onClose={onClose} loading={loading} title="บันทึกคำขอลบเนื้อหา">
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <TextField
          id={itemInputId}
          label="ลิงก์หรือรหัสประกาศ"
          value={itemInput}
          onChange={(e) => {
            setItemInput(e.target.value);
            if (fieldError.item) setFieldError((prev) => ({ ...prev, item: undefined }));
          }}
          placeholder="https://…/items/7c21… หรือ UUID"
          error={fieldError.item}
          disabled={loading}
        />

        {previewStatus === "loading" ? (
          <div className="rounded-[12px] bg-bg px-3.5 py-3 text-[15px] leading-[22px] text-text-muted">
            กำลังค้นหาประกาศ…
          </div>
        ) : previewStatus === "found" && previewItem ? (
          <AdminDialogSummary
            media={
              <ListingImage
                baseUrl={previewItem.coverImageBaseUrl}
                alt={previewItem.title}
                sizes="48px"
                className="h-12 w-12 shrink-0 rounded-[8px]"
              />
            }
            title={previewItem.title}
            line={`ประกาศ ${shortHexId(previewItem.id)} · ${formatPriceThb(previewItem.priceThb)} · ${adminItemStatusLabel(previewItem.phase, previewItem.status)}`}
          />
        ) : previewStatus === "not_found" ? (
          <div className="rounded-[12px] bg-warning-soft px-3.5 py-3 text-[15px] leading-[22px] text-text">
            ไม่พบประกาศนี้ในระบบ (อาจถูกลบถาวรแล้วหลังสิ้นสุดครบ {LIMITS.endedRetentionDays} วัน)
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="ช่องทาง"
            placeholder="เลือก"
            value={channel}
            onChange={(v) => setChannel(v as TakedownChannel)}
            options={channelOptions}
            disabled={loading}
          />
          <Select
            label="ผู้ยื่น"
            placeholder="เลือก"
            value={requester}
            onChange={(v) => setRequester(v as TakedownRequester)}
            options={requesterOptions}
            disabled={loading}
          />
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={receivedInputId}
              className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]"
            >
              วันที่ได้รับ
            </label>
            <input
              id={receivedInputId}
              type="datetime-local"
              value={receivedAtInput}
              onChange={(e) => {
                setReceivedAtInput(e.target.value);
                if (fieldError.receivedAt) {
                  setFieldError((prev) => ({ ...prev, receivedAt: undefined }));
                }
              }}
              disabled={loading}
              className={[
                "h-12 w-full rounded-[12px] border bg-surface px-3.5 text-[15px] text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15",
                fieldError.receivedAt ? "border-danger" : "border-border",
              ].join(" ")}
            />
            {fieldError.receivedAt ? (
              <p role="alert" className="text-[15px] leading-[22px] text-danger">
                {fieldError.receivedAt}
              </p>
            ) : null}
          </div>
        </div>

        <Select
          label="เหตุตามคำขอ"
          placeholder="เลือกเหตุ"
          value={grounds}
          onChange={(v) => setGrounds(v as TakedownGrounds)}
          options={groundsOptions}
          disabled={loading}
        />

        <TextField
          id={refInputId}
          label="เลขอ้างอิง"
          value={reference}
          onChange={(e) => {
            setReference(e.target.value);
            if (fieldError.reference) setFieldError((prev) => ({ ...prev, reference: undefined }));
          }}
          placeholder="เช่น อีเมล 4 ธ.ค. เรื่อง “แจ้งสินค้าละเมิด” หรือเลขหนังสือ"
          counter={`${codePointLength(reference.trim())}/${LIMITS.takedownReferenceMaxChars}`}
          helperText="ห้ามใส่ชื่อ อีเมล หรือเบอร์โทรของผู้ยื่น ต้นฉบับอยู่ในกล่องอีเมลของทีม"
          error={fieldError.reference}
          disabled={loading}
        />

        <AdminDialogError message={error} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          auditText="บันทึกเป็น TAKEDOWN_REQUEST_RECEIVED ใน access log แล้วตัดสินจากหน้ารายการ"
          confirm={
            <Button type="submit" variant="primary" loading={loading}>
              บันทึกคำขอ
            </Button>
          }
        />
      </form>
    </AdminDialog>
  );
}

export function RejectTakedownDialog({
  open,
  onClose,
  code,
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  code: string | null;
  loading: boolean;
  error: string | null;
  onSubmit: (rejectReason: TakedownRejectReason) => void;
}) {
  const [reason, setReason] = useState<TakedownRejectReason>("NOT_UNLAWFUL");
  const [prevKey, setPrevKey] = useState<string | null>(null);
  const key = open && code ? code : null;
  if (key !== prevKey) {
    setPrevKey(key);
    if (open) setReason("NOT_UNLAWFUL");
  }

  if (!code) return null;

  const options: SelectOption[] = TAKEDOWN_REJECT_REASONS.map((r) => ({
    value: r,
    label: TAKEDOWN_REJECT_REASON_LABELS[r],
  }));

  return (
    <AdminDialog open={open} onClose={onClose} loading={loading} title={`ปฏิเสธคำขอ ${code}?`}>
      <div className="flex flex-col gap-4">
        <p className="text-[15px] leading-[22px] text-text">
          ประกาศยังแสดงตามปกติ ต้องเลือกเหตุผลที่ปฏิเสธ
        </p>

        <Select
          label="เหตุผลที่ปฏิเสธ"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as TakedownRejectReason)}
          options={options}
          disabled={loading}
        />

        <AdminDialogError message={error} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          confirm={
            <Button variant="danger" loading={loading} onClick={() => onSubmit(reason)}>
              ปฏิเสธคำขอ
            </Button>
          }
        />
      </div>
    </AdminDialog>
  );
}
