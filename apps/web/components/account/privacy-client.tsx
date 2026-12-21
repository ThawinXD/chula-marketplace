"use client";

import {
  LIMITS,
  type EmailPreferences,
  type ErrorCode,
  type MeResponse,
  type MetaResponse,
} from "@chula-marketplace/shared";
import {
  AlertTriangle,
  ChevronLeft,
  FileText,
  Image as ImageIcon,
  Info,
  Lock,
  Smartphone,
  Trash2,
  User,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { deleteAccountAction, updateEmailPreferencesAction } from "@/app/me/privacy/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Button } from "@/components/ui/button";
import { Sheet, useOverlayLock } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { Switch } from "@/components/ui/switch";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { getPolicyChanges, latestPolicyVersion } from "@/content/policy-changes";
import { dataExportStatus } from "@/lib/copy/data-export";
import { accountErrorCopy, emailPreferencesErrorCopy } from "@/lib/copy/errors";
import { clearAllListingDrafts } from "@/lib/draft-storage";
import { formatIctDateStamp, maskEmail } from "@/lib/format";
import { clearHeaderProfile } from "@/lib/header-profile";

const CONFIRM_PHRASE = "DELETE MY ACCOUNT";
const GRACE_DAYS = Math.round(LIMITS.graceHours / 24);

function parseFilenameFromHeader(header: string | null): string | null {
  if (!header) return null;
  const match = /filename="([^"]+)"/i.exec(header);
  return match?.[1] ?? null;
}

/** Child-mounted overlay registration so JSX sibling order determines stack order. */
function DeleteOverlayLock({
  dismissible,
  onClose,
  panelRef,
}: {
  dismissible: boolean;
  onClose: () => void;
  panelRef: React.RefObject<HTMLDivElement | null>;
}) {
  useOverlayLock(true, dismissible, onClose, panelRef);
  return null;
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
  const expirySwitchId = useId();
  const moderationSwitchId = useId();
  const deleteTitleId = useId();
  const deletePanelRef = useRef<HTMLDivElement>(null);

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

  // Missing while the API is older than this page: both default to on.
  const [emailPrefs, setEmailPrefs] = useState<EmailPreferences>(() => ({
    expiryReminders: me.emailPreferences?.expiryReminders ?? true,
    moderationNotices: me.emailPreferences?.moderationNotices ?? true,
  }));
  const [savingPref, setSavingPref] = useState<Partial<Record<keyof EmailPreferences, boolean>>>({});

  const maskedEmail = maskEmail(me.email);
  const exportStatus = dataExportStatus(me.dataExport);
  const policyVersion =
    latestPolicyVersion(me.ackedPolicyVersions) ?? latestPolicyVersion(meta.policyVersions) ?? meta.policyVersions.tos;
  const policySummary = getPolicyChanges(policyVersion);
  const reauthHref = "/api/auth/google/start?reauth=1";

  const closeDelete = () => setDeleteOpen(false);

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
        clearHeaderProfile();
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
      // Defer revocation so Safari/Firefox finish handing the blob URL to their download manager.
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast("ดาวน์โหลดข้อมูลแล้ว");
      router.refresh(); // re-reads GET /me so the downloads-left text counts this one
    } catch {
      setExportError(accountErrorCopy("OFFLINE"));
    } finally {
      setExporting(false);
    }
  }

  async function handleEmailPrefChange(key: keyof EmailPreferences, value: boolean) {
    if (savingPref[key] || isOffline) return;
    const previous = emailPrefs[key];
    setEmailPrefs((prefs) => ({ ...prefs, [key]: value }));
    setSavingPref((s) => ({ ...s, [key]: true }));
    try {
      const res = await updateEmailPreferencesAction({ [key]: value });
      if (res.ok) {
        setEmailPrefs((prefs) => ({ ...prefs, [key]: res.emailPreferences[key] }));
        return;
      }

      setEmailPrefs((prefs) => ({ ...prefs, [key]: previous }));
      if (res.code === "UNAUTHENTICATED") {
        clearHeaderProfile();
        router.push("/login?next=/me/privacy");
        return;
      }
      showToast(emailPreferencesErrorCopy(res.code), { tone: "alert" });
    } catch {
      setEmailPrefs((prefs) => ({ ...prefs, [key]: previous }));
      showToast(emailPreferencesErrorCopy("OFFLINE"), { tone: "alert" });
    } finally {
      setSavingPref((s) => ({ ...s, [key]: false }));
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
    try {
      const res = await deleteAccountAction(confirmText);
      if (res.ok) {
        clearHeaderProfile();
        clearAllListingDrafts();
        setDeleteOpen(false);
        setReauthOpen(false);
        router.push("/account-deleted");
        router.refresh();
        return;
      }

      if (res.code === "UNAUTHENTICATED") {
        clearHeaderProfile();
        router.push("/login?next=/me/privacy");
        return;
      }

      if (res.code === "REAUTH_REQUIRED") {
        setReauthOpen(true);
        return;
      }

      setDeleteError(accountErrorCopy(res.code, { retryAfterSec: res.retryAfterSec, maskedEmail }));
    } catch {
      setDeleteError(accountErrorCopy("OFFLINE"));
    } finally {
      setDeleting(false);
    }
  }

  const cardClass = "flex flex-col gap-3 rounded-[16px] border border-border bg-surface p-4 md:p-5";
  const cardTitleClass = "text-[15px] leading-[24px] font-medium";
  const cardTextClass =
    "text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]";

  const deleteActions = (
    <>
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
        onClick={closeDelete}
        className="md:w-auto"
      >
        ยกเลิก
      </Button>
    </>
  );

  return (
    <>
      <div className="flex w-full max-w-[560px] flex-col gap-4 md:gap-5">
        <div>
          <h1 className="hidden text-[26px] leading-[36px] font-bold text-text md:block">
            ข้อมูลและความเป็นส่วนตัว
          </h1>
          <p className="text-[13px] leading-[20px] text-text-muted md:mt-1 md:text-[15px] md:leading-[22px]">
            ดาวน์โหลดข้อมูลของคุณ ดูข้อกำหนด ตั้งค่าอีเมล หรือลบบัญชี
          </p>
        </div>

        <div className="flex flex-col gap-4">
          {/* 1. Data Export */}
          <section className={cardClass}>
            <div className="flex flex-col gap-1">
              <h2 className={`${cardTitleClass} text-text`}>ดาวน์โหลดข้อมูลของฉัน</h2>
              <p className={cardTextClass}>
                ไฟล์ JSON ที่มีโปรไฟล์ ประกาศ อุปกรณ์ที่เข้าสู่ระบบ ประวัติการรับทราบ
                รายงานที่คุณส่ง และบันทึกการใช้งานของคุณ
              </p>
            </div>

            {exportError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <p>{exportError}</p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="secondary"
                size="lg"
                loading={exporting}
                disabled={isOffline || exportStatus.exhausted}
                onClick={() => void handleExportData()}
              >
                ดาวน์โหลด JSON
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
          <section className={cardClass}>
            <div className="flex flex-col gap-1">
              <h2 className={`${cardTitleClass} text-text`}>ข้อกำหนดและประกาศความเป็นส่วนตัว</h2>

              {me.needsPolicyAck ? (
                <p className="text-[13px] leading-[20px] text-warning md:text-[15px] md:leading-[22px]">
                  คุณยังไม่ได้รับทราบข้อกำหนดและประกาศความเป็นส่วนตัวฉบับล่าสุด ·{" "}
                  <Link
                    href="/welcome?next=/me/privacy"
                    className="font-medium text-primary hover:underline"
                  >
                    รับทราบตอนนี้
                  </Link>
                </p>
              ) : (
                <p className={cardTextClass}>คุณรับทราบฉบับ {policySummary.dateLabel} แล้ว</p>
              )}
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px] leading-[20px] text-primary md:text-[15px] md:leading-[22px]">
              <Link href="/legal/terms" className="hover:underline">
                ข้อกำหนดการใช้งาน
              </Link>
              <Link href="/legal/privacy" className="hover:underline">
                ประกาศความเป็นส่วนตัว
              </Link>
            </div>
          </section>

          {/* 3. Email notifications */}
          <section className={cardClass} aria-labelledby={`${expirySwitchId}-card`}>
            <h2 id={`${expirySwitchId}-card`} className={`${cardTitleClass} text-text`}>
              การแจ้งเตือนทางอีเมล
            </h2>

            <Switch
              id={expirySwitchId}
              checked={emailPrefs.expiryReminders}
              disabled={isOffline || savingPref.expiryReminders === true}
              onChange={(v) => void handleEmailPrefChange("expiryReminders", v)}
              label="อีเมลเตือนประกาศหมดอายุ"
              description={`ส่งเมื่อประกาศหมดอายุ ต่ออายุได้อีก ${GRACE_DAYS} วัน`}
            />

            <div className="flex flex-col gap-2">
              <Switch
                id={moderationSwitchId}
                checked={emailPrefs.moderationNotices}
                disabled={isOffline || savingPref.moderationNotices === true}
                onChange={(v) => void handleEmailPrefChange("moderationNotices", v)}
                label="อีเมลแจ้งผลการตรวจสอบประกาศ"
                description="ส่งเมื่อประกาศถูกซ่อนเพื่อตรวจสอบ หรือถูกผู้ดูแลลบ พร้อมเหตุผล"
              />
              {!emailPrefs.moderationNotices ? (
                <div className="flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2.5 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  <p>
                    ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมลว่าประกาศถูกซ่อนหรือถูกลบเพราะอะไร ดูได้ที่หน้า
                    <Link href="/me/listings" className="font-medium text-primary hover:underline">
                      ประกาศของฉัน
                    </Link>
                  </p>
                </div>
              ) : null}
            </div>

            <p className={`${cardTextClass} border-t border-border pt-3`}>
              อีเมลต้อนรับส่งครั้งเดียวตอนสร้างบัญชี เราไม่ส่งอีเมลโฆษณา
            </p>
          </section>

          {/* 4. Delete Account */}
          <section className={cardClass}>
            <div className="flex flex-col gap-1">
              <h2 className={`${cardTitleClass} text-danger`}>ลบบัญชี</h2>
              <p className={cardTextClass}>
                ปิดประกาศทั้งหมด ลบรูปภาพ ช่องทางติดต่อ และข้อมูลส่วนตัวทันที
                บันทึกการใช้งานเก็บต่อตามกฎหมายอย่างน้อย {LIMITS.endedRetentionDays} วัน
              </p>
            </div>

            <div>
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
                ลบบัญชี…
              </Button>
            </div>
          </section>
        </div>
      </div>

      {/* Delete account: a full page on mobile, a centred modal on desktop */}
      {deleteOpen ? (
        <div
          ref={deletePanelRef}
          tabIndex={-1}
          className="fixed inset-0 z-50 flex flex-col bg-bg focus:outline-none md:items-center md:justify-center md:bg-scrim md:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={deleteTitleId}
          onClick={(e) => {
            if (e.target === e.currentTarget && !deleting && !reauthOpen) {
              closeDelete();
            }
          }}
        >
          <DeleteOverlayLock
            dismissible={!deleting}
            onClose={closeDelete}
            panelRef={deletePanelRef}
          />
          {/* Mobile app bar */}
          <div className="shrink-0 border-b border-border bg-surface pt-[env(safe-area-inset-top)] md:hidden">
            <div className="flex h-14 items-center gap-1 px-2">
              <button
                type="button"
                disabled={deleting}
                onClick={closeDelete}
                aria-label="ย้อนกลับ"
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
              >
                <ChevronLeft className="h-6 w-6" aria-hidden="true" />
              </button>
              <p className="flex-1 truncate text-[17px] leading-[26px] font-semibold text-text">
                ลบบัญชี
              </p>
            </div>
          </div>

          <div
            className="flex min-h-0 flex-1 flex-col md:w-full md:max-w-[520px] md:flex-none md:rounded-[20px] md:bg-surface md:shadow-xl"
          >
            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:max-h-[calc(90dvh-104px)] md:px-7 md:pt-7 md:pb-4">
              <div className="flex flex-col gap-4">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-danger-soft text-danger">
                  <Trash2 className="h-7 w-7" aria-hidden="true" />
                </div>

                <h2 id={deleteTitleId} className="text-[20px] leading-[30px] font-semibold text-text">
                  ลบบัญชีถาวร?
                </h2>

                {/* Deleted immediately */}
                <div className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-4">
                  <p className="text-[15px] leading-[24px] font-medium text-text">
                    สิ่งที่จะถูกลบทันที
                  </p>
                  <ul className="flex flex-col gap-3 text-[15px] leading-[24px] font-medium text-text">
                    {[
                      { icon: ImageIcon, text: "ประกาศทั้งหมด รูปภาพ และช่องทางติดต่อ" },
                      { icon: User, text: "ชื่อ อีเมล และรูปโปรไฟล์" },
                      { icon: Smartphone, text: "การเข้าสู่ระบบในทุกอุปกรณ์" },
                    ].map(({ icon: Icon, text }) => (
                      <li key={text} className="flex items-start gap-3">
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-danger-soft text-danger">
                          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                        </span>
                        <span>{text}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Legal retention */}
                <div className="flex flex-col gap-3 rounded-[14px] border border-border bg-surface p-4">
                  <p className="text-[15px] leading-[24px] font-medium text-text">
                    สิ่งที่ต้องเก็บไว้ตามกฎหมาย
                  </p>
                  <div className="flex items-start gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-info-soft text-info">
                      <FileText className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <div className="flex flex-col gap-0.5">
                      <p className="text-[15px] leading-[24px] font-medium text-text">
                        บันทึกการใช้งานระบบ (log)
                      </p>
                      <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                        เก็บตาม พ.ร.บ.คอมพิวเตอร์ฯ อย่างน้อย {LIMITS.endedRetentionDays} วัน แล้วจึงลบ
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-[12px] bg-info-soft p-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
                  <Info className="h-5 w-5 shrink-0 text-info md:mt-px" aria-hidden="true" />
                  <p>
                    แนะนำให้
                    <button
                      type="button"
                      disabled={exporting || isOffline || exportStatus.exhausted}
                      onClick={() => void handleExportData()}
                      className="underline underline-offset-2 hover:opacity-80 disabled:no-underline disabled:opacity-100 cursor-pointer disabled:cursor-default"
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
                    className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>{exportError}</p>
                  </div>
                ) : null}

                {deleteError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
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
              </div>
            </div>

            {/* Actions: a fixed bar on mobile, right-aligned in the modal on desktop */}
            <div className="flex shrink-0 flex-col gap-2 border-t border-border bg-surface px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] md:flex-row-reverse md:items-center md:justify-start md:gap-2.5 md:rounded-b-[20px] md:border-t-0 md:px-7 md:pt-0 md:pb-7">
              {deleteActions}
            </div>
          </div>
        </div>
      ) : null}
      {/* Re-authentication sheet / dialog (Figma 6.7) */}
      <Sheet
        open={reauthOpen}
        onClose={() => setReauthOpen(false)}
        ariaLabel="เข้าสู่ระบบอีกครั้งเพื่อยืนยัน"
        hideCloseButton
        headerDivider={false}
      >
        <div className="flex flex-col items-center gap-3.5 px-2 pb-2 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary-soft text-primary">
            <Lock className="h-[26px] w-[26px]" aria-hidden="true" />
          </div>

          <h3 className="text-[20px] leading-[30px] font-semibold text-text">
            เข้าสู่ระบบอีกครั้งเพื่อยืนยัน
          </h3>
          <p className="text-[15px] leading-[24px] text-text-muted">
            เพื่อความปลอดภัย ต้องเข้าสู่ระบบภายใน {LIMITS.recentLoginForErasureMinutes}{" "}
            นาทีก่อนลบบัญชี ใช้บัญชีเดิม
            {me.email ? (
              <>
                {" "}
                <span className="whitespace-nowrap">{maskedEmail}</span>
              </>
            ) : null}
          </p>

          {reauthMismatch ? (
            <div
              role="alert"
              className="w-full rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-left text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
            >
              {accountErrorCopy("REAUTH_ACCOUNT_MISMATCH", { maskedEmail })}
            </div>
          ) : null}

          <GoogleSignInButton href={reauthHref} disabled={isOffline} />

          <Button variant="ghost" size="lg" fullWidth onClick={() => setReauthOpen(false)}>
            ยกเลิก
          </Button>
        </div>
      </Sheet>
    </>
  );
}
