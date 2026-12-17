"use client";

import {
  ANNOUNCEMENT_TONES,
  cleanSingleLine,
  codePointLength,
  LIMITS,
  normalizeAnnouncementLinkUrl,
  type AdminAnnouncement,
  type AnnouncementRequest,
  type AnnouncementTone,
} from "@chula-marketplace/shared";
import { useId, useState } from "react";
import {
  AdminDialog,
  AdminDialogError,
  AdminDialogFooter,
  AdminDialogOption,
  AdminOptionLabel,
} from "@/components/admin/admin-dialog-parts";
import { AdminAnnouncementPreview } from "@/components/admin/admin-announcement-preview";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, type SelectOption } from "@/components/ui/select";
import { TextareaField, TextField } from "@/components/ui/text-field";
import { ANNOUNCEMENT_TONE_LABELS, adminErrorCopy } from "@/lib/copy/admin";
import { fromIctDateTimeInput, toIctDateTimeInput } from "@/lib/format";

export function AdminAnnouncementDialog({
  open,
  onClose,
  editing,
  referenceNowIso,
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  editing: AdminAnnouncement | null;
  referenceNowIso: string;
  loading: boolean;
  error: string | null;
  onSubmit: (payload: { mode: "create" | "edit"; id?: string; data: AnnouncementRequest }) => void;
}) {
  const msgId = useId();
  const linkId = useId();
  const startId = useId();
  const endId = useId();
  const dismissId = useId();

  const [message, setMessage] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [tone, setTone] = useState<AnnouncementTone>("INFO");
  const [startsAtInput, setStartsAtInput] = useState("");
  const [endsAtInput, setEndsAtInput] = useState("");
  const [dismissible, setDismissible] = useState(true);
  const [dismissManual, setDismissManual] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const [initKey, setInitKey] = useState<string | null>(null);
  const nextKey = open ? (editing ? `edit:${editing.id}` : "create") : null;
  if (nextKey !== initKey) {
    setInitKey(nextKey);
    if (open) {
      setLocalError(null);
      if (editing) {
        setMessage(editing.message);
        setLinkUrl(editing.linkUrl ?? "");
        setTone(editing.tone);
        setStartsAtInput(toIctDateTimeInput(editing.startsAt));
        setEndsAtInput(toIctDateTimeInput(editing.endsAt));
        setDismissible(editing.dismissible);
        setDismissManual(editing.dismissible !== (editing.tone === "INFO"));
      } else {
        const now = Date.parse(referenceNowIso);
        setMessage("");
        setLinkUrl("");
        setTone("INFO");
        setStartsAtInput(toIctDateTimeInput(new Date(now).toISOString()));
        setEndsAtInput(toIctDateTimeInput(new Date(now + 3 * 86_400_000).toISOString()));
        setDismissible(true);
        setDismissManual(false);
      }
    }
  }

  const normalizedMessage = cleanSingleLine(message);
  const msgLen = codePointLength(normalizedMessage);
  const trimmedLink = linkUrl.trim();
  const previewLinkValid =
    trimmedLink === "" || normalizeAnnouncementLinkUrl(trimmedLink) !== null;

  const parsedStartIso = fromIctDateTimeInput(startsAtInput);
  const isFutureSchedule =
    parsedStartIso !== null && Date.parse(parsedStartIso) > Date.parse(referenceNowIso) + 60_000;

  const toneOptions: SelectOption[] = ANNOUNCEMENT_TONES.map((t) => ({
    value: t,
    label: ANNOUNCEMENT_TONE_LABELS[t],
  }));

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);

    if (/[\r\n]/.test(message) || msgLen < 1 || msgLen > LIMITS.announcementMaxChars) {
      setLocalError(adminErrorCopy("VALIDATION_FAILED", "announcement"));
      return;
    }

    let normalizedLink: string | null = null;
    if (trimmedLink !== "") {
      normalizedLink = normalizeAnnouncementLinkUrl(trimmedLink);
      if (!normalizedLink) {
        setLocalError(adminErrorCopy("VALIDATION_FAILED", "announcement"));
        return;
      }
    }

    const startsIso = fromIctDateTimeInput(startsAtInput);
    const endsIso = fromIctDateTimeInput(endsAtInput);
    if (!startsIso || !endsIso) {
      setLocalError(adminErrorCopy("VALIDATION_FAILED", "announcement"));
      return;
    }

    const startMs = Date.parse(startsIso);
    const endMs = Date.parse(endsIso);
    // When publishing immediately ("เผยแพร่ตอนนี้"), preserve current second precision so
    // replacing a just-stopped announcement within the same minute never hits a false overlap.
    const effectiveStartMs = !editing && !isFutureSchedule ? Math.max(Date.now(), startMs) : startMs;
    if (endMs <= effectiveStartMs || endMs - effectiveStartMs > LIMITS.announcementMaxDays * 86_400_000) {
      setLocalError(adminErrorCopy("VALIDATION_FAILED", "announcement"));
      return;
    }

    onSubmit({
      mode: editing ? "edit" : "create",
      id: editing?.id,
      data: {
        message: normalizedMessage,
        linkUrl: normalizedLink,
        tone,
        dismissible,
        startsAt: new Date(effectiveStartMs).toISOString(),
        endsAt: endsIso,
      },
    });
  }

  const displayedError = localError ?? error;

  return (
    <AdminDialog
      open={open}
      onClose={onClose}
      loading={loading}
      title={editing ? "แก้ไขข้อความที่ตั้งเวลาไว้" : "สร้างข้อความแจ้งทั้งเว็บ"}
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-3.5">
        <TextareaField
          id={msgId}
          label="ข้อความ"
          rows={3}
          value={message}
          onChange={(e) => {
            setMessage(e.target.value.replace(/[\r\n]+/g, " "));
            setLocalError(null);
          }}
          placeholder="เช่น ช่วงย้ายออกปลายเทอม นัดรับของในพื้นที่ส่วนกลางของหอ"
          helperText={`${msgLen}/${LIMITS.announcementMaxChars} ตัวอักษร · ทุกคนเห็นข้อความนี้ ห้ามใส่ชื่อ เบอร์โทร หรือช่องทางติดต่อของใคร`}
          disabled={loading}
        />

        <TextField
          id={linkId}
          label="ลิงก์ “อ่านเพิ่มเติม” (ไม่บังคับ · ขึ้นต้นด้วย / หรือ https://)"
          value={linkUrl}
          onChange={(e) => {
            setLinkUrl(e.target.value);
            setLocalError(null);
          }}
          placeholder="/legal/terms#safety"
          error={
            trimmedLink && !previewLinkValid
              ? "ลิงก์ต้องขึ้นต้นด้วย / (ไม่ใช่ //) หรือ https://"
              : undefined
          }
          disabled={loading}
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Select
            label="โทน"
            placeholder="เลือกโทน"
            value={tone}
            onChange={(val) => {
              const nextTone = val as AnnouncementTone;
              setTone(nextTone);
              if (!dismissManual) {
                setDismissible(nextTone === "INFO");
              }
            }}
            options={toneOptions}
            disabled={loading}
          />

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={startId}
              className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]"
            >
              เริ่ม
            </label>
            <input
              id={startId}
              type="datetime-local"
              value={startsAtInput}
              onChange={(e) => {
                setStartsAtInput(e.target.value);
                setLocalError(null);
              }}
              disabled={loading}
              className="h-12 w-full rounded-[12px] border border-border bg-surface px-3.5 text-[15px] text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor={endId}
              className="text-[13px] leading-[18px] font-medium text-text md:text-[15px] md:leading-[22px]"
            >
              สิ้นสุด (ไม่เกิน {LIMITS.announcementMaxDays} วัน)
            </label>
            <input
              id={endId}
              type="datetime-local"
              value={endsAtInput}
              onChange={(e) => {
                setEndsAtInput(e.target.value);
                setLocalError(null);
              }}
              disabled={loading}
              className="h-12 w-full rounded-[12px] border border-border bg-surface px-3.5 text-[15px] text-text focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
          </div>
        </div>

        <AdminDialogOption>
          <Checkbox
            id={dismissId}
            checked={dismissible}
            disabled={loading}
            onChange={(checked) => {
              setDismissible(checked);
              setDismissManual(true);
            }}
            label={<AdminOptionLabel>ให้ผู้ใช้กดปิดได้</AdminOptionLabel>}
            description="ปิดแล้วไม่แสดงอีกในเบราว์เซอร์นั้น จนกว่าจะมีข้อความใหม่"
          />
        </AdminDialogOption>

        <div className="flex flex-col gap-2">
          <p className="text-[15px] leading-[24px] font-medium text-text">ตัวอย่างบนมือถือ</p>
          <AdminAnnouncementPreview
            tone={tone}
            message={normalizedMessage || "ตัวอย่างข้อความแจ้งทั้งเว็บจะแสดงตรงนี้"}
            hasLink={Boolean(trimmedLink)}
            dismissible={dismissible}
            className="max-w-[358px]"
          />
        </div>

        <AdminDialogError message={displayedError} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          auditText={`บันทึกเป็น ${editing ? "ANNOUNCEMENT_UPDATED" : "ANNOUNCEMENT_CREATED"} ใน access log`}
          confirm={
            <Button type="submit" variant="primary" loading={loading}>
              {isFutureSchedule ? "ตั้งเวลา" : "เผยแพร่ตอนนี้"}
            </Button>
          }
        />
      </form>
    </AdminDialog>
  );
}
