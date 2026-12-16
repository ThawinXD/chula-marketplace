"use client";

import {
  LIMITS,
  type ErrorCode,
  type MeResponse,
  type MetaResponse,
} from "@chula-marketplace/shared";
import {
  AlertTriangle,
  ChevronLeft,
  Download,
  FileText,
  Image as ImageIcon,
  Info,
  Lock,
  Smartphone,
  Trash2,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { deleteAccountAction } from "@/app/me/privacy/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Button, buttonClasses } from "@/components/ui/button";
import { Sheet } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { getPolicyChanges } from "@/content/policy-changes";
import { dataExportStatus } from "@/lib/copy/data-export";
import { accountErrorCopy } from "@/lib/copy/errors";
import { formatIctDateStamp, maskEmail } from "@/lib/format";
import { clearHeaderProfile } from "@/lib/header-profile";

const CONFIRM_PHRASE = "DELETE MY ACCOUNT";

function parseFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="([^"]+)"/i.exec(header);
  return match?.[1] ?? null;
}

export function PrivacyClient({
  me,
  meta,
  initialDeleteOpen = false,
  reauthMismatch = false,
}: {
  me: MeResponse;
  meta: MetaResponse;
  initialDeleteOpen?: boolean;
  reauthMismatch?: boolean;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();
  const confirmInputId = useId();

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(initialDeleteOpen || reauthMismatch);
  const [reauthOpen, setReauthOpen] = useState(reauthMismatch);
  const [confirmText, setConfirmText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(
    reauthMismatch
      ? accountErrorCopy("REAUTH_ACCOUNT_MISMATCH", { maskedEmail: maskEmail(me.email) })
      : null,
  );

  const maskedEmail = maskEmail(me.email);
  const exportStatus = dataExportStatus(me.dataExport);
  const policyVersion = me.ackedPolicyVersions.tos ?? meta.policyVersions.tos;
  const policySummary = getPolicyChanges(policyVersion);
  const reauthHref = `/api/auth/google/start?reauth=1${
    me.email ? `&login_hint=${encodeURIComponent(me.email)}` : ""
  }`;

  useEffect(() => {
    if (!deleteOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !deleting && !reauthOpen) {
        setDeleteOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [deleteOpen, deleting, reauthOpen]);

  async function handleExportData() {
    if (exporting) return;
    if (isOffline) {
      setExportError(accountErrorCopy("OFFLINE"));
      return;
    }

    setExporting(true);
    setExportError(null);
    try {
      const res = await fetch("/api/me/export", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login?next=/me/privacy");
        return;
      }

      if (!res.ok) {
        const retryHeader = res.headers.get("retry-after");
        const retryFromHeader = retryHeader ? Number(retryHeader) : undefined;
        const body = (await res.json().catch(() => null)) as {
          error?: { code?: ErrorCode | "OFFLINE" };
          retryAfterSec?: number;
        } | null;
        const code = body?.error?.code;
        const secs = body?.retryAfterSec ?? retryFromHeader;

        if (res.status === 429 || code === "RATE_LIMITED") {
          setExportError(accountErrorCopy("EXPORT_RATE_LIMITED", { retryAfterSec: secs }));
          router.refresh(); // the allowance changed elsewhere (another tab): show the real count
        } else if (res.status >= 500 || code === "OFFLINE") {
          setExportError(accountErrorCopy("OFFLINE"));
        } else {
          setExportError(accountErrorCopy(code ?? "UNKNOWN"));
        }
        return;
      }

      const blob = await res.blob();
      const filename =
        parseFilenameFromHeader(res.headers.get("content-disposition")) ??
        `talad-hor-data-${formatIctDateStamp()}.json`;
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      showToast("ดาวน์โหลดข้อมูลแล้ว");
      router.refresh(); // re-reads GET /me so the downloads-left text counts this one
    } catch {
      setExportError(accountErrorCopy("OFFLINE"));
    } finally {
      setExporting(false);
    }
  }

  async function handleDeleteSubmit() {
    if (deleting) return;
    if (confirmText.trim() !== CONFIRM_PHRASE) return;
    if (isOffline) {
      setDeleteError(accountErrorCopy("OFFLINE"));
      return;
    }

    setDeleting(true);
    setDeleteError(null);
    const res = await deleteAccountAction(confirmText);
    setDeleting(false);

    if (res.ok) {
      clearHeaderProfile();
      setDeleteOpen(false);
      setReauthOpen(false);
      router.push("/account-deleted");
      router.refresh();
      return;
    }

    if (res.code === "UNAUTHENTICATED") {
      router.push("/login?next=/me/privacy");
      return;
    }

    if (res.code === "REAUTH_REQUIRED") {
      setReauthOpen(true);
      return;
    }

    setDeleteError(accountErrorCopy(res.code, { retryAfterSec: res.retryAfterSec, maskedEmail }));
  }

  return (
    <>
      <div className="flex w-full max-w-[680px] flex-col gap-5">
        <div>
          <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
            ข้อมูลและความเป็นส่วนตัว
          </h1>
          <p className="text-[14px] leading-[22px] text-text-muted md:mt-1 md:text-[15px]">
            ดาวน์โหลดข้อมูลของคุณ ดูข้อกำหนด หรือลบบัญชี
          </p>
        </div>

        {/* 1. Data Export */}
        <section className="flex flex-col gap-3 rounded-[16px] border border-border bg-surface p-5">
          <div>
            <h2 className="text-[17px] leading-[26px] font-semibold text-text">
              ดาวน์โหลดข้อมูลของฉัน
            </h2>
            <p className="mt-1 text-[14px] leading-[22px] text-text-muted md:text-[15px]">
              ไฟล์ JSON ที่มีโปรไฟล์ ประกาศ อุปกรณ์ที่เข้าสู่ระบบ ประวัติการรับทราบ
              รายงานที่คุณส่ง และบันทึกการใช้งานของคุณ
            </p>
          </div>

          {exportError ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] leading-[20px] text-danger"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{exportError}</p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <Button
              variant="secondary"
              size="lg"
              loading={exporting}
              disabled={isOffline || exportStatus.exhausted}
              onClick={() => void handleExportData()}
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              <span>ดาวน์โหลด JSON</span>
            </Button>
            <span
              className={[
                "text-[13px] leading-[20px] md:text-[15px] md:leading-[22px]",
                exportStatus.exhausted ? "text-warning" : "text-text-muted",
              ].join(" ")}
            >
              {exportStatus.label}
            </span>
          </div>
        </section>

        {/* 2. Terms & Privacy */}
        <section className="flex flex-col gap-2.5 rounded-[16px] border border-border bg-surface p-5">
          <h2 className="text-[17px] leading-[26px] font-semibold text-text">
            ข้อกำหนดและประกาศความเป็นส่วนตัว
          </h2>

          {me.needsPolicyAck ? (
            <p className="text-[14px] leading-[22px] text-warning">
              คุณยังไม่ได้รับทราบข้อกำหนดและประกาศความเป็นส่วนตัวฉบับล่าสุด ·{" "}
              <Link href="/welcome?next=/me/privacy" className="font-medium text-primary hover:underline">
                รับทราบตอนนี้
              </Link>
            </p>
          ) : (
            <p className="text-[14px] leading-[22px] text-text-muted md:text-[15px]">
              คุณรับทราบฉบับ {policySummary.dateLabel} แล้ว
            </p>
          )}

          <div className="flex flex-wrap gap-5 pt-1 text-[14px] leading-[20px] font-medium text-primary md:text-[15px]">
            <Link href="/legal/terms" className="hover:underline">
              ข้อกำหนดการใช้งาน
            </Link>
            <Link href="/legal/privacy" className="hover:underline">
              ประกาศความเป็นส่วนตัว
            </Link>
          </div>
        </section>

        {/* 3. Delete Account */}
        <section className="flex flex-col gap-3 rounded-[16px] border border-border bg-surface p-5">
          <div>
            <h2 className="text-[17px] leading-[26px] font-semibold text-danger">ลบบัญชี</h2>
            <p className="mt-1 text-[14px] leading-[22px] text-text-muted md:text-[15px]">
              ปิดประกาศทั้งหมด ลบรูปภาพ ช่องทางติดต่อ และข้อมูลส่วนตัวทันที
              บันทึกการใช้งานเก็บต่อตามกฎหมายอย่างน้อย {LIMITS.endedRetentionDays} วัน
            </p>
          </div>

          <div className="pt-1">
            <Button
              variant="danger"
              size="lg"
              disabled={isOffline}
              onClick={() => {
                setConfirmText("");
                setDeleteError(null);
                setReauthOpen(false);
                setDeleteOpen(true);
              }}
            >
              ลบบัญชี...
            </Button>
          </div>
        </section>
      </div>

      {/* Delete Account Confirmation (Full-screen on mobile 6.6 / Centered Modal on desktop 6.13) */}
      {deleteOpen ? (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-bg md:items-center md:justify-center md:bg-scrim md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ลบบัญชีถาวร?"
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting && !reauthOpen) {
              setDeleteOpen(false);
            }
          }}
        >
          {/* Mobile 56px top bar */}
          <div className="shrink-0 border-b border-border bg-surface pt-[env(safe-area-inset-top)] md:hidden">
            <div className="flex h-14 items-center justify-between px-2">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteOpen(false)}
                aria-label="ย้อนกลับ"
                className="inline-flex h-10 w-10 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <h2 className="text-[17px] leading-[26px] font-semibold text-text">ลบบัญชี</h2>
              <span className="h-10 w-10" aria-hidden="true" />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-4 pt-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:flex-none md:w-full md:max-w-[500px] md:max-h-[90dvh] md:rounded-[20px] md:border md:border-border md:bg-surface md:p-6 md:shadow-xl">
            <div className="mx-auto flex max-w-[460px] flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger">
                  <Trash2 className="h-6 w-6" aria-hidden="true" />
                </div>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setDeleteOpen(false)}
                  aria-label="ปิด"
                  className="hidden h-8 w-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted md:inline-flex cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <h3 className="text-[22px] leading-[30px] font-bold text-text">ลบบัญชีถาวร?</h3>

              {/* Deleted immediately */}
              <div className="rounded-[16px] border border-border bg-surface p-4">
                <p className="text-[15px] leading-[22px] font-semibold text-text">
                  สิ่งที่จะถูกลบทันที
                </p>
                <ul className="mt-3 flex flex-col gap-3 text-[14px] leading-[20px] text-text">
                  <li className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
                      <ImageIcon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>ประกาศทั้งหมด รูปภาพ และช่องทางติดต่อ</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
                      <User className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>ชื่อ อีเมล และรูปโปรไฟล์</span>
                  </li>
                  <li className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
                      <Smartphone className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span>การเข้าสู่ระบบในทุกอุปกรณ์</span>
                  </li>
                </ul>
              </div>

              {/* Legal retention */}
              <div className="rounded-[16px] border border-border bg-surface p-4">
                <p className="text-[15px] leading-[22px] font-semibold text-text">
                  สิ่งที่ต้องเก็บไว้ตามกฎหมาย
                </p>
                <div className="mt-3 flex items-start gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-info-soft text-info">
                    <FileText className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div>
                    <p className="text-[14px] leading-[20px] font-medium text-text">
                      บันทึกการใช้งานระบบ (log)
                    </p>
                    <p className="mt-0.5 text-[13px] leading-[18px] text-text-muted">
                      เก็บตาม พ.ร.บ.คอมพิวเตอร์ฯ อย่างน้อย {LIMITS.endedRetentionDays} วัน แล้วจึงลบ
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-2.5 rounded-[14px] bg-info-soft px-4 py-3 text-[13px] leading-[20px] text-info">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>
                  แนะนำให้{" "}
                  <button
                    type="button"
                    disabled={exporting || isOffline || exportStatus.exhausted}
                    onClick={() => void handleExportData()}
                    className="font-semibold underline hover:opacity-80 disabled:opacity-50 cursor-pointer"
                  >
                    ดาวน์โหลดข้อมูลของคุณก่อน
                  </button>{" "}
                  เพื่อความปลอดภัย ต้องเข้าสู่ระบบใหม่ภายใน {LIMITS.recentLoginForErasureMinutes}{" "}
                  นาทีก่อนลบบัญชี
                </p>
              </div>

              {exportError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[13px] leading-[20px] text-danger"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{exportError}</p>
                </div>
              ) : null}

              {deleteError ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] leading-[20px] text-danger"
                >
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{deleteError}</p>
                </div>
              ) : null}

              <TextField
                id={confirmInputId}
                label={`พิมพ์ ${CONFIRM_PHRASE} เพื่อยืนยัน`}
                placeholder={CONFIRM_PHRASE}
                autoComplete="off"
                spellCheck={false}
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                disabled={deleting}
              />

              <div className="flex flex-col gap-2 pt-1 md:flex-row-reverse md:items-center md:justify-start">
                <Button
                  variant="danger"
                  size="lg"
                  fullWidth
                  loading={deleting}
                  disabled={confirmText.trim() !== CONFIRM_PHRASE || isOffline}
                  onClick={() => void handleDeleteSubmit()}
                  className="md:w-auto"
                >
                  ลบบัญชีถาวร
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  fullWidth
                  disabled={deleting}
                  onClick={() => setDeleteOpen(false)}
                  className="md:w-auto"
                >
                  ยกเลิก
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Re-authentication sheet / dialog (Figma 6.7) */}
      <Sheet
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        hideCloseButton
        headerDivider={false}
      >
        <div className="flex flex-col items-center gap-4 pb-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Lock className="h-6 w-6" aria-hidden="true" />
          </div>

          <div>
            <h3 className="text-[20px] leading-[28px] font-bold text-text">
              เข้าสู่ระบบอีกครั้งเพื่อยืนยัน
            </h3>
            <p className="mt-1.5 text-[14px] leading-[22px] text-text-muted md:text-[15px]">
              เพื่อความปลอดภัย ต้องเข้าสู่ระบบภายใน {LIMITS.recentLoginForErasureMinutes}{" "}
              นาทีก่อนลบบัญชี ใช้บัญชีเดิม
            </p>
            {me.email ? (
              <p className="mt-1 text-[15px] leading-[22px] font-medium text-text">
                {maskedEmail}
              </p>
            ) : null}
          </div>

          {reauthMismatch ? (
            <div
              role="alert"
              className="w-full rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-left text-[13px] leading-[20px] text-danger"
            >
              {accountErrorCopy("REAUTH_ACCOUNT_MISMATCH", { maskedEmail })}
            </div>
          ) : null}

          <GoogleSignInButton href={reauthHref} disabled={isOffline} />

          <button
            type="button"
            onClick={() => setReauthOpen(false)}
            className={buttonClasses({ variant: "ghost", size: "sm" })}
          >
            ยกเลิก
          </button>
        </div>
      </Sheet>
    </>
  );
}
