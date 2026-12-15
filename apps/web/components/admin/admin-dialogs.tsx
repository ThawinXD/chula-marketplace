"use client";

import {
  LEGAL_HOLD_REASONS,
  LEGAL_HOLD_RELEASE_REASONS,
  PROFILE_RESET_REASONS,
  REPORT_REASONS,
  type AdminBanRequest,
  type AdminLegalHoldRequest,
  type AdminReportEntry,
  type LegalHoldReason,
  type LegalHoldReleaseReason,
  type ProfileResetReason,
  type ReportReason,
} from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Clock,
  Eye,
  FileText,
  Flag,
  Image as ImageIcon,
  Info,
  Lock,
  ShieldAlert,
  Trash2,
  User,
} from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog } from "@/components/ui/dialog";
import { ListingImage } from "@/components/ui/listing-image";
import { Select, type SelectOption } from "@/components/ui/select";
import {
  ADMIN_REPORT_REASON_LABELS,
  LEGAL_HOLD_REASON_LABELS,
  LEGAL_HOLD_RELEASE_LABELS,
  PROFILE_RESET_REASON_LABELS,
  shortHexId,
} from "@/lib/copy/admin";
import { formatPriceThb, formatThaiShortDate } from "@/lib/format";

export function AdminRemoveDialog({
  open,
  onClose,
  item,
  allowBanSeller = true,
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  item: {
    itemId: string;
    title: string;
    priceThb: number;
    sellerName: string | null;
    coverImageBaseUrl: string;
    legalHold: boolean;
    suggestedReason: ReportReason;
    reports: readonly AdminReportEntry[];
  } | null;
  allowBanSeller?: boolean;
  loading: boolean;
  error: string | null;
  onSubmit: (payload: {
    reason: ReportReason;
    banSeller: boolean;
    legalHold: boolean;
  }) => void;
}) {
  const [reason, setReason] = useState<ReportReason>(item?.suggestedReason ?? "SCAM");
  const [banSeller, setBanSeller] = useState(false);
  const [legalHold, setLegalHold] = useState(false);
  const [prevKey, setPrevKey] = useState<string | null>(null);

  const key = open && item ? item.itemId : null;
  if (key !== prevKey) {
    setPrevKey(key);
    if (open && item) {
      setReason(item.suggestedReason);
      setBanSeller(false);
      setLegalHold(item.legalHold);
    }
  }

  if (!item) return null;

  const counts = new Map<ReportReason, number>();
  for (const r of item.reports) {
    counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  }

  const reasonOptions: SelectOption[] = REPORT_REASONS.map((code) => {
    const count = counts.get(code) ?? 0;
    let description: string | undefined;
    if (count > 0 && code === item.suggestedReason) {
      description = `ถูกรายงาน ${count} ครั้ง · เลือกไว้ให้`;
    } else if (count > 0) {
      description = `ถูกรายงาน ${count} ครั้ง`;
    }
    return {
      value: code,
      label: ADMIN_REPORT_REASON_LABELS[code],
      description,
    };
  });

  return (
    <Dialog
      open={open}
      onClose={loading ? () => {} : onClose}
      dismissible={!loading}
      title="ลบประกาศนี้?"
      maxWidthClass="max-w-[520px]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-[14px] border border-border bg-surface-muted/70 p-3">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] bg-surface-muted">
            <ListingImage
              baseUrl={item.coverImageBaseUrl}
              alt={item.title}
              sizes="48px"
              className="h-full w-full"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] leading-[22px] font-semibold text-text">
              {item.title}
            </p>
            <p className="text-[13px] leading-[18px] text-text-muted">
              {formatPriceThb(item.priceThb)} · {item.sellerName ?? "ผู้ใช้"} ·{" "}
              {item.reports.length} รายงาน
            </p>
          </div>
        </div>

        <div>
          <p className="text-[14px] leading-[20px] font-semibold text-text">เมื่อลบแล้ว</p>
          <ul className="mt-2 flex flex-col gap-2 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
            <li className="flex items-start gap-2">
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>ประกาศหายจากตลาดและผลการค้นหาทันที</span>
            </li>
            <li className="flex items-start gap-2">
              <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              <span>
                {legalHold || item.legalHold
                  ? "รูปภาพและช่องทางติดต่อยังเก็บไว้ระหว่างระงับ (legal hold)"
                  : "รูปภาพถูกลบถาวร และช่องทางติดต่อถูกล้าง"}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Flag className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>รายงาน {item.reports.length} รายการถูกบันทึกว่า “ยืนยันการละเมิด”</span>
            </li>
            <li className="flex items-start gap-2">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>ผู้ขายเห็นสถานะ “ลบโดยผู้ดูแล” พร้อมเหตุผลที่เลือกด้านล่าง</span>
            </li>
          </ul>
        </div>

        <Select
          label="เหตุผลที่ผู้ขายจะเห็น"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as ReportReason)}
          options={reasonOptions}
          disabled={loading}
        />

        <div className="flex flex-col gap-2.5">
          {allowBanSeller ? (
            <div className="rounded-[12px] border border-border p-3">
              <Checkbox
                id="admin-remove-ban-seller"
                checked={banSeller}
                disabled={loading}
                onChange={(checked) => {
                  setBanSeller(checked);
                  if (checked && reason === "SCAM") {
                    setLegalHold(true);
                  }
                }}
                label={
                  <span>
                    <span className="block font-semibold text-text">แบนผู้ขายด้วย</span>
                    <span className="block text-[13px] text-text-muted">
                      ลบประกาศอื่นทั้งหมดของผู้ขาย และออกจากระบบในทุกอุปกรณ์
                    </span>
                  </span>
                }
              />
            </div>
          ) : (
            <div className="rounded-[12px] border border-border bg-surface-muted/60 p-3 text-[13px] text-text-muted">
              ผู้ขายเป็นบัญชีผู้ดูแลระบบ ไม่สามารถแบนได้
            </div>
          )}

          <div className="rounded-[12px] border border-border p-3">
            <Checkbox
              id="admin-remove-legal-hold"
              checked={legalHold || item.legalHold}
              disabled={loading || item.legalHold}
              onChange={setLegalHold}
              label={
                <span>
                  <span className="block font-semibold text-text">
                    ระงับไว้เป็นหลักฐานก่อน (legal hold)
                  </span>
                  <span className="block text-[13px] text-text-muted">
                    ไม่ลบรูปและช่องทางติดต่อ จนกว่าจะปลดการระงับ ใช้เมื่อมีการแจ้งความหรือหน่วยงานขอข้อมูล
                  </span>
                </span>
              }
            />
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            ยกเลิก
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={loading}
            onClick={() =>
              onSubmit({
                reason,
                banSeller: allowBanSeller ? banSeller : false,
                legalHold: legalHold || item.legalHold,
              })
            }
          >
            ลบประกาศ
          </Button>
        </div>

        <p className="flex items-center gap-1.5 border-t border-border pt-3 text-[12px] text-text-muted">
          <Info className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
          <span>การกระทำนี้จะถูกบันทึกใน access log พร้อมรหัสผู้ดูแล</span>
        </p>
      </div>
    </Dialog>
  );
}

export function AdminLegalHoldDialog({
  open,
  onClose,
  item,
  defaultReason = "SCAM_EVIDENCE",
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  item: {
    id: string;
    title: string;
    priceThb: number;
    sellerName: string | null;
    coverImageBaseUrl: string;
    reportCount?: number;
  } | null;
  defaultReason?: LegalHoldReason;
  loading: boolean;
  error: string | null;
  onSubmit: (body: AdminLegalHoldRequest) => void;
}) {
  const [reason, setReason] = useState<LegalHoldReason>(defaultReason);
  const [prevKey, setPrevKey] = useState<string | null>(null);

  const key = open && item ? `${item.id}:${defaultReason}` : null;
  if (key !== prevKey) {
    setPrevKey(key);
    if (open) setReason(defaultReason);
  }

  if (!item) return null;

  const options: SelectOption[] = LEGAL_HOLD_REASONS.map((r) => ({
    value: r,
    label: LEGAL_HOLD_REASON_LABELS[r],
  }));

  return (
    <Dialog
      open={open}
      onClose={loading ? () => {} : onClose}
      dismissible={!loading}
      title="ระงับไว้เป็นหลักฐาน?"
      maxWidthClass="max-w-[520px]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-[14px] border border-border bg-surface-muted/70 p-3">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] bg-surface-muted">
            <ListingImage
              baseUrl={item.coverImageBaseUrl}
              alt={item.title}
              sizes="48px"
              className="h-full w-full"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-text">{item.title}</p>
            <p className="text-[13px] text-text-muted">
              {formatPriceThb(item.priceThb)} · {item.sellerName ?? "ผู้ใช้"}
              {item.reportCount !== undefined ? ` · ${item.reportCount} รายงาน` : ""}
            </p>
          </div>
        </div>

        <div>
          <p className="text-[14px] font-semibold text-text">ระหว่างระงับ</p>
          <ul className="mt-2 flex flex-col gap-2 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
            <li className="flex items-start gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>รูปภาพและช่องทางติดต่อไม่ถูกลบ แม้ประกาศจะสิ้นสุดหรือถูกลบ</span>
            </li>
            <li className="flex items-start gap-2">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              <span>ประกาศไม่ถูกลบถาวรหลัง 90 วัน จนกว่าจะปลดการระงับ</span>
            </li>
            <li className="flex items-start gap-2">
              <Eye className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>สถานะที่ผู้ใช้เห็นไม่เปลี่ยน การระงับไม่ได้ซ่อนหรือคืนสถานะประกาศ</span>
            </li>
            <li className="flex items-start gap-2">
              <FileText className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>ถ้ามีหนังสือหรือเลขคดี ให้บันทึกในทะเบียนคำขอลบเนื้อหาด้วย</span>
            </li>
          </ul>
        </div>

        <Select
          label="เหตุผลที่ระงับ"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as LegalHoldReason)}
          options={options}
          disabled={loading}
        />

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            ยกเลิก
          </Button>
          <Button
            variant="primary"
            size="sm"
            loading={loading}
            onClick={() => onSubmit({ hold: true, reason })}
          >
            ระงับไว้
          </Button>
        </div>

        <p className="flex items-center gap-1.5 border-t border-border pt-3 text-[12px] text-text-muted">
          <Info className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
          <span>การกระทำนี้จะถูกบันทึกใน access log พร้อมรหัสผู้ดูแล</span>
        </p>
      </div>
    </Dialog>
  );
}

export function AdminReleaseHoldDialog({
  open,
  onClose,
  item,
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  item: {
    id: string;
    title: string;
    priceThb: number;
    coverImageBaseUrl: string;
    legalHoldSince: string | null;
    isEnded: boolean;
  } | null;
  loading: boolean;
  error: string | null;
  onSubmit: (body: AdminLegalHoldRequest) => void;
}) {
  const [reason, setReason] = useState<LegalHoldReleaseReason>("CASE_CLOSED");
  const [prevKey, setPrevKey] = useState<string | null>(null);

  const key = open && item ? item.id : null;
  if (key !== prevKey) {
    setPrevKey(key);
    if (open) setReason("CASE_CLOSED");
  }

  if (!item) return null;

  const options: SelectOption[] = LEGAL_HOLD_RELEASE_REASONS.map((r) => ({
    value: r,
    label: LEGAL_HOLD_RELEASE_LABELS[r],
  }));

  return (
    <Dialog
      open={open}
      onClose={loading ? () => {} : onClose}
      dismissible={!loading}
      title="ปลดการระงับ?"
      maxWidthClass="max-w-[500px]"
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3 rounded-[14px] border border-border bg-surface-muted/70 p-3">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-[10px] bg-surface-muted">
            <ListingImage
              baseUrl={item.coverImageBaseUrl}
              alt={item.title}
              sizes="48px"
              className="h-full w-full"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-semibold text-text">{item.title}</p>
            <p className="text-[13px] text-text-muted">
              {formatPriceThb(item.priceThb)}
              {item.legalHoldSince
                ? ` · ระงับตั้งแต่ ${formatThaiShortDate(item.legalHoldSince)}`
                : ""}
            </p>
          </div>
        </div>

        {item.isEnded ? (
          <div>
            <p className="text-[14px] font-semibold text-text">
              ประกาศนี้สิ้นสุดแล้ว เมื่อปลดการระงับ
            </p>
            <ul className="mt-2 flex flex-col gap-2 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
              <li className="flex items-start gap-2">
                <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
                <span>รูปภาพถูกลบถาวรทันที</span>
              </li>
              <li className="flex items-start gap-2">
                <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
                <span>ช่องทางติดต่อถูกล้างทันที</span>
              </li>
              <li className="flex items-start gap-2">
                <Clock className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
                <span>ประกาศถูกลบถาวรตามรอบปกติ (90 วันหลังสิ้นสุด)</span>
              </li>
              <li className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                <span>ย้อนกลับไม่ได้ ถ้ายังต้องใช้เป็นหลักฐาน ให้ส่งออกตาม runbook ก่อน</span>
              </li>
            </ul>
          </div>
        ) : (
          <div className="rounded-[12px] bg-info-soft px-3.5 py-2.5 text-[14px] text-info">
            ประกาศกลับไปเป็นไปตามรอบปกติ
          </div>
        )}

        <Select
          label="เหตุผลที่ปลด"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as LegalHoldReleaseReason)}
          options={options}
          disabled={loading}
        />

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            ยกเลิก
          </Button>
          <Button
            variant={item.isEnded ? "danger" : "primary"}
            size="sm"
            loading={loading}
            onClick={() => onSubmit({ hold: false, reason })}
          >
            ปลดการระงับ
          </Button>
        </div>

        <p className="flex items-center gap-1.5 border-t border-border pt-3 text-[12px] text-text-muted">
          <Info className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
          <span>การกระทำนี้จะถูกบันทึกใน access log พร้อมรหัสผู้ดูแล</span>
        </p>
      </div>
    </Dialog>
  );
}

export function AdminBanUserDialog({
  open,
  onClose,
  user,
  defaultReason = "SCAM",
  totalListingsCount,
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  user: {
    id: string;
    name: string;
    liveListings: number;
    upheldReports?: number;
    accountAgeDays?: number;
    avatarUrl?: string | null;
  } | null;
  defaultReason?: ReportReason;
  totalListingsCount?: number;
  loading: boolean;
  error: string | null;
  onSubmit: (body: AdminBanRequest) => void;
}) {
  const [reason, setReason] = useState<ReportReason>(defaultReason);
  const [legalHold, setLegalHold] = useState(defaultReason === "SCAM");
  const [holdManuallyEdited, setHoldManuallyEdited] = useState(false);
  const [prevKey, setPrevKey] = useState<string | null>(null);

  const key = open && user ? `${user.id}:${defaultReason}` : null;
  if (key !== prevKey) {
    setPrevKey(key);
    if (open && user) {
      setReason(defaultReason);
      setLegalHold(defaultReason === "SCAM");
      setHoldManuallyEdited(false);
    }
  }

  if (!user) return null;

  const options: SelectOption[] = REPORT_REASONS.map((r) => ({
    value: r,
    label: ADMIN_REPORT_REASON_LABELS[r],
  }));

  return (
    <Dialog
      open={open}
      onClose={loading ? () => {} : onClose}
      dismissible={!loading}
      title="แบนผู้ใช้นี้?"
      maxWidthClass="max-w-[520px]"
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-[14px] border border-border bg-surface-muted/70 px-4 py-3">
          <p className="text-[15px] font-semibold text-text">
            {user.name} ({shortHexId(user.id)})
          </p>
          <p className="mt-0.5 text-[13px] text-text-muted">
            {user.accountAgeDays !== undefined ? `บัญชีอายุ ${user.accountAgeDays} วัน · ` : ""}
            ประกาศที่แสดงอยู่ {user.liveListings}
            {user.upheldReports !== undefined
              ? ` · รายงานที่ยืนยันแล้ว ${user.upheldReports}`
              : ""}
          </p>
        </div>

        <div>
          <p className="text-[14px] font-semibold text-text">เมื่อแบนแล้ว</p>
          <ul className="mt-2 flex flex-col gap-2 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
            <li className="flex items-start gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>
                ออกจากระบบทุกอุปกรณ์ทันที และเข้าสู่ระบบด้วยบัญชี Google นี้ไม่ได้อีก
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Trash2 className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              <span>
                ประกาศที่แสดงอยู่ {user.liveListings} รายการถูกลบ{" "}
                {legalHold ? "(เก็บหลักฐานไว้)" : "รูปภาพถูกลบถาวร ช่องทางติดต่อถูกล้าง"}
              </span>
            </li>
            <li className="flex items-start gap-2">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>ข้อมูลบัญชีและ access log ยังอยู่ตามระยะเวลาปกติ</span>
            </li>
          </ul>
        </div>

        <Select
          label="เหตุผลที่แบน (ผู้ใช้ไม่เห็น)"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => {
            const next = v as ReportReason;
            setReason(next);
            if (!holdManuallyEdited) {
              setLegalHold(next === "SCAM");
            }
          }}
          options={options}
          disabled={loading}
        />

        <div className="rounded-[12px] border border-border p-3">
          <Checkbox
            id="admin-ban-legal-hold"
            checked={legalHold}
            disabled={loading}
            onChange={(checked) => {
              setLegalHold(checked);
              setHoldManuallyEdited(true);
            }}
            label={
              <span>
                <span className="block font-semibold text-text">
                  ระงับประกาศทั้งหมดของผู้ใช้นี้ไว้เป็นหลักฐานก่อน (legal hold)
                </span>
                <span className="block text-[13px] text-text-muted">
                  รูปภาพและช่องทางติดต่อของ
                  {totalListingsCount !== undefined
                    ? `ทั้ง ${totalListingsCount} ประกาศ`
                    : "ประกาศทั้งหมด"}
                  จะไม่ถูกลบ จนกว่าจะปลดการระงับทีละประกาศ
                </span>
              </span>
            }
          />
        </div>

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            ยกเลิก
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={loading}
            onClick={() => onSubmit({ reason, legalHold })}
          >
            แบนผู้ใช้
          </Button>
        </div>

        <p className="flex items-center gap-1.5 border-t border-border pt-3 text-[12px] text-text-muted">
          <Info className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
          <span>การกระทำนี้จะถูกบันทึกใน access log พร้อมรหัสผู้ดูแล</span>
        </p>
      </div>
    </Dialog>
  );
}

export function AdminResetProfileDialog({
  open,
  onClose,
  user,
  loading,
  error,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  user: {
    id: string;
    name: string;
    googleShortName: string | null;
  } | null;
  loading: boolean;
  error: string | null;
  onSubmit: (reason: ProfileResetReason) => void;
}) {
  const [reason, setReason] = useState<ProfileResetReason>("CONTACT_DETAILS");
  const [prevKey, setPrevKey] = useState<string | null>(null);

  const key = open && user ? user.id : null;
  if (key !== prevKey) {
    setPrevKey(key);
    if (open) setReason("CONTACT_DETAILS");
  }

  if (!user) return null;

  const options: SelectOption[] = PROFILE_RESET_REASONS.map((r) => ({
    value: r,
    label: PROFILE_RESET_REASON_LABELS[r],
  }));

  return (
    <Dialog
      open={open}
      onClose={loading ? () => {} : onClose}
      dismissible={!loading}
      title="รีเซ็ตโปรไฟล์?"
      maxWidthClass="max-w-[480px]"
    >
      <div className="flex flex-col gap-4">
        <div className="rounded-[14px] border border-border bg-surface-muted/70 px-4 py-3">
          <p className="text-[15px] font-semibold text-text">
            {user.name} ({shortHexId(user.id)})
          </p>
          <p className="mt-0.5 text-[13px] text-text-muted">
            จะกลับไปใช้ชื่อจาก Google: {user.googleShortName ?? "ชื่อย่อบัญชี"}
          </p>
        </div>

        <div>
          <p className="text-[14px] font-semibold text-text">เมื่อรีเซ็ตแล้ว</p>
          <ul className="mt-2 flex flex-col gap-2 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
            <li className="flex items-start gap-2">
              <User className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>ล้างชื่อที่ตั้งเอง ประกาศทุกรายการแสดงชื่อจาก Google ทันที</span>
            </li>
            <li className="flex items-start gap-2">
              <ImageIcon className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-hidden="true" />
              <span>รูปโปรไฟล์ถูกลบถาวร</span>
            </li>
            <li className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
              <span>ผู้อื่นไม่เห็นว่ามีการรีเซ็ต เจ้าของบัญชีตั้งชื่อและรูปใหม่ได้</span>
            </li>
          </ul>
        </div>

        <Select
          label="เหตุผล (ผู้ใช้ไม่เห็น)"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as ProfileResetReason)}
          options={options}
          disabled={loading}
        />

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] text-danger"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{error}</p>
          </div>
        ) : null}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button variant="ghost" size="sm" onClick={onClose} disabled={loading}>
            ยกเลิก
          </Button>
          <Button
            variant="danger"
            size="sm"
            loading={loading}
            onClick={() => onSubmit(reason)}
          >
            รีเซ็ตโปรไฟล์
          </Button>
        </div>

        <p className="flex items-center gap-1.5 border-t border-border pt-3 text-[12px] text-text-muted">
          <Info className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
          <span>การกระทำนี้จะถูกบันทึกใน access log พร้อมรหัสผู้ดูแล</span>
        </p>
      </div>
    </Dialog>
  );
}
