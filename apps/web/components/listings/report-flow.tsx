"use client";

import { codePointLength, LIMITS, type ReportReason } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Eye,
  Lock,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { useEffect, useId, useState } from "react";
import { submitReportAction } from "@/app/items/[id]/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Button } from "@/components/ui/button";
import { Dialog, Sheet } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { TextareaField } from "@/components/ui/text-field";
import { REPORT_REASONS_UI, reportErrorCopy, type ReportReasonMeta } from "@/lib/copy/errors";

export interface ReportFlowProps {
  itemId: string;
  open: boolean;
  signedInHint: boolean;
  alreadyReported: boolean;
  onClose: () => void;
  onMarkedReported: () => void;
}

type ReportView = "login" | "step1" | "step2" | "submitted" | "already_reported";

function useIsDesktop(): boolean {
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  return isDesktop;
}

function SafetyNoticeBox({ reason }: { reason: ReportReasonMeta }) {
  const isDanger = reason.noticeTone === "danger";
  return (
    <div
      className={[
        "flex items-start gap-2.5 rounded-[12px] p-3.5 text-[13px] leading-[20px] md:text-[14px] md:leading-[22px]",
        isDanger ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning",
      ].join(" ")}
    >
      <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{reason.noticeTitle}</p>
        <p className="mt-0.5 opacity-95">{reason.noticeBody}</p>
      </div>
    </div>
  );
}

function ReasonRadioList({
  selectedReason,
  onSelect,
  name,
}: {
  selectedReason: ReportReason | null;
  onSelect: (reason: ReportReason) => void;
  name: string;
}) {
  return (
    <div className="flex flex-col gap-2" role="radiogroup" aria-label="เหตุผลการรายงาน">
      {REPORT_REASONS_UI.map((reason) => {
        const checked = selectedReason === reason.value;
        return (
          <label
            key={reason.value}
            className={[
              "flex cursor-pointer items-center gap-3 rounded-[14px] border px-4 py-3 transition-colors",
              checked
                ? "border-primary bg-primary-soft/65"
                : "border-border bg-surface hover:bg-surface-muted",
            ].join(" ")}
          >
            <input
              type="radio"
              name={name}
              value={reason.value}
              checked={checked}
              onChange={() => onSelect(reason.value)}
              className="sr-only"
            />
            <span
              className={[
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-colors",
                checked ? "border-primary bg-primary" : "border-border bg-surface",
              ].join(" ")}
              aria-hidden="true"
            >
              {checked ? <span className="h-2 w-2 rounded-full bg-white" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] leading-[22px] font-semibold text-text">
                {reason.label}
              </span>
              <span className="block text-[13px] leading-[18px] text-text-muted md:text-[14px]">
                {reason.subtitle}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

function ReportSubmittedBody({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-2 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-success-soft text-success">
        <Check className="h-7 w-7 stroke-[2.5]" aria-hidden="true" />
      </div>
      <div>
        <h3 className="text-[20px] leading-[28px] font-semibold text-text">
          ส่งรายงานแล้ว ขอบคุณ
        </h3>
        <p className="mt-1.5 text-[14px] leading-[22px] text-text-muted md:text-[15px]">
          ผู้ดูแลจะตรวจสอบประกาศนี้ ระหว่างนี้อย่าโอนเงินให้ผู้ขายรายนี้
        </p>
      </div>

      <div className="w-full rounded-[14px] border border-border bg-surface-muted/70 p-4 text-left">
        <p className="text-[14px] leading-[20px] font-semibold text-text">สิ่งที่จะเกิดขึ้นต่อไป</p>
        <ul className="mt-2.5 flex flex-col gap-2 text-[13px] leading-[20px] text-text-muted md:text-[14px]">
          <li className="flex items-start gap-2">
            <Lock className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
            <span>ผู้ขายจะไม่รู้ว่าคุณเป็นผู้รายงาน</span>
          </li>
          <li className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
            <span>ผู้ดูแลจะตรวจสอบตามข้อกำหนดการใช้งาน</span>
          </li>
          <li className="flex items-start gap-2">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-text-subtle" aria-hidden="true" />
            <span>หากพบว่าผิดกฎ ประกาศจะถูกนำออกทันที</span>
          </li>
        </ul>
      </div>

      <Button variant="primary" size="lg" fullWidth onClick={onDone}>
        กลับไปดูประกาศ
      </Button>
    </div>
  );
}

function AlreadyReportedBody({ onDone }: { onDone: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 py-2 text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-info-soft text-info">
        <ShieldCheck className="h-6 w-6" aria-hidden="true" />
      </div>
      <div>
        <h3 className="text-[18px] leading-[26px] font-semibold text-text">
          คุณรายงานประกาศนี้แล้ว
        </h3>
        <p className="mt-1 text-[14px] leading-[22px] text-text-muted md:text-[15px]">
          ผู้ดูแลกำลังตรวจสอบประกาศนี้ อยู่ระหว่างดำเนินการ
        </p>
      </div>
      <Button variant="secondary" size="lg" fullWidth onClick={onDone}>
        เข้าใจแล้ว
      </Button>
    </div>
  );
}

export function ReportFlow({
  itemId,
  open,
  signedInHint,
  alreadyReported,
  onClose,
  onMarkedReported,
}: ReportFlowProps) {
  const { isOffline } = useSiteStatus();
  const isDesktop = useIsDesktop();
  const detailsId = useId();
  const radioName = useId();

  const [selectedReason, setSelectedReason] = useState<ReportReason | null>(null);
  const [details, setDetails] = useState("");
  const [view, setView] = useState<ReportView>(() =>
    !signedInHint ? "login" : alreadyReported ? "already_reported" : "step1",
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prevOpen, setPrevOpen] = useState(open);

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setErrorMessage(null);
      if (!signedInHint) {
        setView("login");
      } else if (alreadyReported) {
        setView("already_reported");
      } else {
        setView("step1");
        setSelectedReason(null);
        setDetails("");
      }
    }
  }

  const returnHref = `/api/auth/google/start?next=${encodeURIComponent(`/items/${itemId}?report=1`)}`;
  const selectedMeta = selectedReason
    ? REPORT_REASONS_UI.find((r) => r.value === selectedReason) ?? null
    : null;
  const detailsLen = codePointLength(details);
  const detailsTooLong = detailsLen > LIMITS.reportDetailsMaxChars;

  async function handleSubmit() {
    if (!selectedReason || submitting || detailsTooLong) return;
    if (isOffline) {
      setErrorMessage(reportErrorCopy("OFFLINE"));
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    const res = await submitReportAction(itemId, {
      reason: selectedReason,
      details: details.trim() ? details : undefined,
    });
    setSubmitting(false);

    if (res.ok) {
      onMarkedReported();
      setView("submitted");
      return;
    }

    if (res.code === "UNAUTHENTICATED") {
      setView("login");
      return;
    }

    if (res.code === "ALREADY_REPORTED") {
      onMarkedReported();
      setView("already_reported");
      return;
    }

    setErrorMessage(reportErrorCopy(res.code, res.retryAfterSec));
  }

  if (!open) return null;

  if (view === "login") {
    return (
      <Sheet open={open} onClose={onClose} title="เข้าสู่ระบบเพื่อรายงานประกาศ">
        <div className="flex flex-col gap-4 pb-2">
          <p className="text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            เฉพาะสมาชิกจึงส่งรายงานได้ เพื่อป้องกันการกลั่นแกล้งและสแปม ผู้ขายจะไม่เห็นว่าใครเป็นผู้รายงาน
          </p>
          <GoogleSignInButton href={returnHref} disabled={isOffline} />
          <p className="text-center text-[12px] leading-[18px] text-text-subtle md:text-[14px]">
            หลังเข้าสู่ระบบคุณจะกลับมาเพื่อเลือกรายละเอียดการรายงานต่อ
          </p>
        </div>
      </Sheet>
    );
  }

  if (view === "submitted") {
    return isDesktop ? (
      <Dialog open={open} onClose={onClose} maxWidthClass="max-w-[460px]">
        <ReportSubmittedBody onDone={onClose} />
      </Dialog>
    ) : (
      <Sheet open={open} onClose={onClose} hideCloseButton headerDivider={false}>
        <ReportSubmittedBody onDone={onClose} />
      </Sheet>
    );
  }

  if (view === "already_reported") {
    return isDesktop ? (
      <Dialog open={open} onClose={onClose} maxWidthClass="max-w-[420px]">
        <AlreadyReportedBody onDone={onClose} />
      </Dialog>
    ) : (
      <Sheet open={open} onClose={onClose} hideCloseButton headerDivider={false}>
        <AlreadyReportedBody onDone={onClose} />
      </Sheet>
    );
  }

  if (isDesktop) {
    return (
      <Dialog open={open} onClose={onClose} title="รายงานประกาศ" maxWidthClass="max-w-[540px]">
        <div className="flex flex-col gap-4">
          <ReasonRadioList
            selectedReason={selectedReason}
            onSelect={(r) => {
              setSelectedReason(r);
              setErrorMessage(null);
            }}
            name={`${radioName}-desktop`}
          />

          {selectedMeta ? <SafetyNoticeBox reason={selectedMeta} /> : null}

          <TextareaField
            id={detailsId}
            label="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
            placeholder="เช่น ขอโอนมัดจำก่อนนัดเจอ ไม่ยอมให้นัดรับ..."
            value={details}
            onChange={(e) => {
              setDetails(e.target.value);
              setErrorMessage(null);
            }}
            rows={3}
            counter={`${detailsLen}/${LIMITS.reportDetailsMaxChars}`}
            error={detailsTooLong ? reportErrorCopy("VALIDATION_FAILED") : undefined}
          />

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[14px] leading-[20px] text-danger"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <span className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] text-text-muted">
              <Lock className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
              ผู้ขายจะไม่เห็นว่าใครเป็นผู้รายงาน
            </span>
            <div className="flex items-center gap-2">
              <Button variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
                ยกเลิก
              </Button>
              <Button
                variant="danger"
                size="sm"
                loading={submitting}
                disabled={!selectedReason || detailsTooLong || isOffline}
                onClick={() => void handleSubmit()}
              >
                ส่งรายงาน
              </Button>
            </div>
          </div>
        </div>
      </Dialog>
    );
  }

  // Mobile 2-step bottom sheet (Figma 5.3 -> 5.4)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      hideCloseButton
      headerDivider
      footerDivider
      footer={
        view === "step1" ? (
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={!selectedReason || isOffline}
            onClick={() => setView("step2")}
          >
            ถัดไป
          </Button>
        ) : (
          <div className="flex flex-col gap-2.5">
            <p className="flex items-center justify-center gap-1.5 text-[12px] leading-[18px] text-text-muted">
              <Lock className="h-3.5 w-3.5 shrink-0 text-text-subtle" aria-hidden="true" />
              ผู้ขายจะไม่เห็นว่าใครเป็นผู้รายงาน
            </p>
            <Button
              variant="danger"
              size="lg"
              fullWidth
              loading={submitting}
              disabled={!selectedReason || detailsTooLong || isOffline}
              onClick={() => void handleSubmit()}
            >
              ส่งรายงาน
            </Button>
          </div>
        )
      }
    >
      <div className="-mx-4 -mt-4 mb-4 flex items-center justify-between gap-3 border-b border-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {view === "step2" ? (
            <button
              type="button"
              onClick={() => {
                setView("step1");
                setErrorMessage(null);
              }}
              aria-label="ย้อนกลับไปเลือกเหตุผล"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
          ) : null}
          <div className="min-w-0">
            <h2 className="text-[17px] leading-[24px] font-semibold text-text">รายงานประกาศ</h2>
            <p className="text-[12px] leading-[18px] text-text-muted">
              {view === "step1"
                ? "ขั้นที่ 1 จาก 2 · เลือกเหตุผลที่ตรงที่สุด"
                : "ขั้นที่ 2 จาก 2 · รายละเอียด"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted cursor-pointer"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {view === "step1" ? (
        <ReasonRadioList
          selectedReason={selectedReason}
          onSelect={(r) => {
            setSelectedReason(r);
            setErrorMessage(null);
          }}
          name={`${radioName}-mobile`}
        />
      ) : selectedMeta ? (
        <div className="flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-muted/70 px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-[11px] leading-[16px] text-text-muted">เหตุผล</p>
              <p className="truncate text-[15px] leading-[22px] font-semibold text-text">
                {selectedMeta.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setView("step1");
                setErrorMessage(null);
              }}
              className="shrink-0 text-[13px] font-medium text-primary hover:underline cursor-pointer"
            >
              เปลี่ยน
            </button>
          </div>

          <SafetyNoticeBox reason={selectedMeta} />

          <TextareaField
            id={`${detailsId}-mobile`}
            label="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
            placeholder="เช่น ขอโอนมัดจำก่อนนัดเจอ ไม่ยอมให้นัดรับ..."
            value={details}
            onChange={(e) => {
              setDetails(e.target.value);
              setErrorMessage(null);
            }}
            rows={4}
            counter={`${detailsLen}/${LIMITS.reportDetailsMaxChars}`}
            error={detailsTooLong ? reportErrorCopy("VALIDATION_FAILED") : undefined}
          />

          {errorMessage ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[13px] leading-[20px] text-danger"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p>{errorMessage}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  );
}
