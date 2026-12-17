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
  Info,
  Lock,
  Trash2,
  User,
} from "lucide-react";
import { useState } from "react";
import {
  AdminDialog,
  AdminDialogEffects,
  AdminDialogError,
  AdminDialogFooter,
  AdminDialogOption,
  AdminDialogSummary,
  AdminOptionLabel,
} from "@/components/admin/admin-dialog-parts";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ListingImage } from "@/components/ui/listing-image";
import { Select, type SelectOption } from "@/components/ui/select";
import {
  ADMIN_PROHIBITED_ITEM_HINT,
  ADMIN_REPORT_REASON_LABELS,
  LEGAL_HOLD_REASON_LABELS,
  LEGAL_HOLD_RELEASE_LABELS,
  PROFILE_RESET_REASON_LABELS,
  shortHexId,
} from "@/lib/copy/admin";
import { formatPriceThb, formatThaiShortDate } from "@/lib/format";

function ListingTile({ baseUrl, alt }: { baseUrl: string; alt: string }) {
  return (
    <ListingImage
      baseUrl={baseUrl}
      alt={alt}
      sizes="48px"
      className="h-12 w-12 shrink-0 rounded-[8px]"
    />
  );
}

/**
 * Options of the "เหตุผลที่ผู้ขายจะเห็น" menu: each reason says how often it was reported, the
 * most-reported one is marked as preselected, and "สินค้าต้องห้าม" always lists examples.
 */
export function buildRemovalReasonOptions(
  reports: readonly Pick<AdminReportEntry, "reason">[],
  suggestedReason: ReportReason,
): SelectOption[] {
  const counts = new Map<ReportReason, number>();
  for (const r of reports) {
    counts.set(r.reason, (counts.get(r.reason) ?? 0) + 1);
  }
  return REPORT_REASONS.map((code) => {
    const count = counts.get(code) ?? 0;
    const parts: string[] = [];
    if (count > 0) parts.push(`ถูกรายงาน ${count} ครั้ง`);
    if (count > 0 && code === suggestedReason) parts.push("เลือกไว้ให้");
    if (code === "PROHIBITED_ITEM") parts.push(ADMIN_PROHIBITED_ITEM_HINT);
    return {
      value: code,
      label: ADMIN_REPORT_REASON_LABELS[code],
      description: parts.length > 0 ? parts.join(" · ") : undefined,
    };
  });
}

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

  const reasonOptions = buildRemovalReasonOptions(item.reports, item.suggestedReason);
  const suggestionFromReports = item.reports.some((r) => r.reason === item.suggestedReason);
  const holding = legalHold || item.legalHold;

  return (
    <AdminDialog open={open} onClose={onClose} loading={loading} title="ลบประกาศนี้?">
      <div className="flex flex-col gap-4">
        <AdminDialogSummary
          media={<ListingTile baseUrl={item.coverImageBaseUrl} alt={item.title} />}
          title={item.title}
          line={`${formatPriceThb(item.priceThb)} · ${item.sellerName ?? "ผู้ใช้"} · ${item.reports.length} รายงาน`}
        />

        <AdminDialogEffects
          title="เมื่อลบแล้ว"
          effects={[
            { icon: Eye, text: "ประกาศหายจากตลาดและผลการค้นหาทันที" },
            {
              icon: Trash2,
              tone: "danger",
              text: holding
                ? "รูปภาพและช่องทางติดต่อยังเก็บไว้ระหว่างระงับ (legal hold)"
                : "รูปภาพถูกลบถาวร และช่องทางติดต่อถูกล้าง",
            },
            {
              icon: Flag,
              text: `รายงาน ${item.reports.length} รายการถูกบันทึกว่า “ยืนยันการละเมิด”`,
            },
            { icon: User, text: "ผู้ขายเห็นสถานะ “ลบโดยผู้ดูแล” พร้อมเหตุผลที่เลือกด้านล่าง" },
          ]}
        />

        <Select
          label="เหตุผลที่ผู้ขายจะเห็น"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as ReportReason)}
          options={reasonOptions}
          helperText={
            suggestionFromReports ? "เลือกไว้ให้จากเหตุผลที่ถูกรายงานมากที่สุด เปลี่ยนได้" : undefined
          }
          disabled={loading}
        />

        {allowBanSeller ? (
          <AdminDialogOption>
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
              label={<AdminOptionLabel>แบนผู้ขายด้วย</AdminOptionLabel>}
              description="ลบประกาศอื่นทั้งหมดของผู้ขาย และออกจากระบบในทุกอุปกรณ์"
            />
          </AdminDialogOption>
        ) : (
          <div className="rounded-[12px] bg-bg p-3.5 text-[15px] leading-[22px] text-text-muted">
            ผู้ขายเป็นบัญชีผู้ดูแลระบบ ไม่สามารถแบนได้
          </div>
        )}

        <AdminDialogOption>
          <Checkbox
            id="admin-remove-legal-hold"
            checked={holding}
            disabled={loading || item.legalHold}
            onChange={setLegalHold}
            label={<AdminOptionLabel>ระงับไว้เป็นหลักฐานก่อน (legal hold)</AdminOptionLabel>}
            description="ไม่ลบรูปและช่องทางติดต่อ จนกว่าจะปลดการระงับ ใช้เมื่อมีการแจ้งความหรือหน่วยงานขอข้อมูล"
          />
        </AdminDialogOption>

        <AdminDialogError message={error} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          confirm={
            <Button
              variant="danger"
              loading={loading}
              onClick={() =>
                onSubmit({
                  reason,
                  banSeller: allowBanSeller ? banSeller : false,
                  legalHold: holding,
                })
              }
            >
              ลบประกาศ
            </Button>
          }
        />
      </div>
    </AdminDialog>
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
    <AdminDialog open={open} onClose={onClose} loading={loading} title="ระงับไว้เป็นหลักฐาน?">
      <div className="flex flex-col gap-4">
        <AdminDialogSummary
          media={<ListingTile baseUrl={item.coverImageBaseUrl} alt={item.title} />}
          title={item.title}
          line={`${formatPriceThb(item.priceThb)} · ${item.sellerName ?? "ผู้ใช้"}${
            item.reportCount !== undefined ? ` · ${item.reportCount} รายงาน` : ""
          }`}
        />

        <AdminDialogEffects
          title="ระหว่างระงับ"
          effects={[
            { icon: Lock, text: "รูปภาพและช่องทางติดต่อไม่ถูกลบ แม้ประกาศจะสิ้นสุดหรือถูกลบ" },
            {
              icon: Clock,
              tone: "danger",
              text: "ประกาศไม่ถูกลบถาวรหลัง 90 วัน จนกว่าจะปลดการระงับ",
            },
            {
              icon: Eye,
              text: "สถานะที่ผู้ใช้เห็นไม่เปลี่ยน การระงับไม่ได้ซ่อนหรือคืนสถานะประกาศ",
            },
            { icon: FileText, text: "ถ้ามีหนังสือหรือเลขคดี ให้บันทึกในทะเบียนคำขอลบเนื้อหาด้วย" },
          ]}
        />

        <Select
          label="เหตุผลที่ระงับ"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as LegalHoldReason)}
          options={options}
          disabled={loading}
        />

        <AdminDialogError message={error} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          confirm={
            <Button
              variant="primary"
              loading={loading}
              onClick={() => onSubmit({ hold: true, reason })}
            >
              ระงับไว้
            </Button>
          }
        />
      </div>
    </AdminDialog>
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
    /** The listing's state for the summary line, e.g. "ลบโดยผู้ดูแล 4 ธ.ค.". */
    stateLabel?: string;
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

  const summaryLine = [
    formatPriceThb(item.priceThb),
    item.stateLabel,
    item.legalHoldSince ? `ระงับตั้งแต่ ${formatThaiShortDate(item.legalHoldSince)}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <AdminDialog open={open} onClose={onClose} loading={loading} title="ปลดการระงับ?">
      <div className="flex flex-col gap-4">
        <AdminDialogSummary
          media={<ListingTile baseUrl={item.coverImageBaseUrl} alt={item.title} />}
          title={item.title}
          line={summaryLine}
        />

        {item.isEnded ? (
          <AdminDialogEffects
            title="ประกาศนี้สิ้นสุดแล้ว เมื่อปลดการระงับ"
            effects={[
              { icon: Trash2, tone: "danger", text: "รูปภาพถูกลบถาวรทันที" },
              { icon: Trash2, tone: "danger", text: "ช่องทางติดต่อถูกล้างทันที" },
              { icon: Clock, text: "ประกาศถูกลบถาวรตามรอบปกติ (90 วันหลังสิ้นสุด)" },
              {
                icon: AlertTriangle,
                text: "ย้อนกลับไม่ได้ ถ้ายังต้องใช้เป็นหลักฐาน ให้ส่งออกตาม runbook ก่อน",
              },
            ]}
          />
        ) : (
          <AdminDialogEffects
            title="เมื่อปลดการระงับ"
            effects={[{ icon: Clock, text: "ประกาศกลับไปเป็นไปตามรอบปกติ" }]}
          />
        )}

        <Select
          label="เหตุผลที่ปลด"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as LegalHoldReleaseReason)}
          options={options}
          disabled={loading}
        />

        <AdminDialogError message={error} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          confirm={
            <Button
              variant={item.isEnded ? "danger" : "primary"}
              loading={loading}
              onClick={() => onSubmit({ hold: false, reason })}
            >
              ปลดการระงับ
            </Button>
          }
        />
      </div>
    </AdminDialog>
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

  const summaryLine = [
    user.accountAgeDays !== undefined ? `บัญชีอายุ ${user.accountAgeDays} วัน` : undefined,
    `ประกาศที่แสดงอยู่ ${user.liveListings}`,
    user.upheldReports !== undefined ? `รายงานที่ยืนยันแล้ว ${user.upheldReports}` : undefined,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <AdminDialog open={open} onClose={onClose} loading={loading} title="แบนผู้ใช้นี้?">
      <div className="flex flex-col gap-4">
        <AdminDialogSummary
          media={<Avatar src={user.avatarUrl} name={user.name} size={48} />}
          title={`${user.name} (${shortHexId(user.id)})`}
          line={summaryLine}
        />

        <AdminDialogEffects
          title="เมื่อแบนแล้ว"
          effects={[
            {
              icon: Lock,
              text: "ออกจากระบบทุกอุปกรณ์ทันที และเข้าสู่ระบบด้วยบัญชี Google นี้ไม่ได้อีก",
            },
            {
              icon: Trash2,
              tone: "danger",
              text: `ประกาศที่แสดงอยู่ ${user.liveListings} รายการถูกลบ ${
                legalHold ? "(เก็บหลักฐานไว้)" : "รูปภาพถูกลบถาวร ช่องทางติดต่อถูกล้าง"
              }`,
            },
            { icon: Info, text: "ข้อมูลบัญชีและ access log ยังอยู่ตามระยะเวลาปกติ" },
          ]}
        />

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

        <AdminDialogOption>
          <Checkbox
            id="admin-ban-legal-hold"
            checked={legalHold}
            disabled={loading}
            onChange={(checked) => {
              setLegalHold(checked);
              setHoldManuallyEdited(true);
            }}
            label={
              <AdminOptionLabel>
                ระงับประกาศทั้งหมดของผู้ใช้นี้ไว้เป็นหลักฐานก่อน (legal hold)
              </AdminOptionLabel>
            }
            description={`รูปภาพและช่องทางติดต่อของ${
              totalListingsCount !== undefined ? `ทั้ง ${totalListingsCount} ประกาศ` : "ประกาศทั้งหมด"
            }จะไม่ถูกลบ จนกว่าจะปลดการระงับทีละประกาศ`}
          />
        </AdminDialogOption>

        <AdminDialogError message={error} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          confirm={
            <Button
              variant="danger"
              loading={loading}
              onClick={() => onSubmit({ reason, legalHold })}
            >
              แบนผู้ใช้
            </Button>
          }
        />
      </div>
    </AdminDialog>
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
    avatarUrl?: string | null;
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
    <AdminDialog open={open} onClose={onClose} loading={loading} title="รีเซ็ตโปรไฟล์?">
      <div className="flex flex-col gap-4">
        <AdminDialogSummary
          media={<Avatar src={user.avatarUrl} name={user.name} size={48} />}
          title={`${user.name} (${shortHexId(user.id)})`}
          line={`จะกลับไปใช้ชื่อจาก Google: ${user.googleShortName ?? "ชื่อย่อบัญชี"}`}
        />

        <AdminDialogEffects
          title="เมื่อรีเซ็ตแล้ว"
          effects={[
            { icon: User, text: "ล้างชื่อที่ตั้งเอง ประกาศทุกรายการแสดงชื่อจาก Google ทันที" },
            { icon: Trash2, tone: "danger", text: "รูปโปรไฟล์ถูกลบถาวร" },
            {
              icon: Eye,
              text: "ผู้ใช้อื่นไม่เห็นว่ามีการรีเซ็ต เจ้าของบัญชีตั้งชื่อและรูปใหม่ได้",
            },
          ]}
        />

        <Select
          label="เหตุผล (ผู้ใช้ไม่เห็น)"
          placeholder="เลือกเหตุผล"
          value={reason}
          onChange={(v) => setReason(v as ProfileResetReason)}
          options={options}
          disabled={loading}
        />

        <AdminDialogError message={error} />

        <AdminDialogFooter
          onCancel={onClose}
          loading={loading}
          confirm={
            <Button variant="danger" loading={loading} onClick={() => onSubmit(reason)}>
              รีเซ็ตโปรไฟล์
            </Button>
          }
        />
      </div>
    </AdminDialog>
  );
}
