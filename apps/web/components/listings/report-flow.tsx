"use client";

import { codePointLength, LIMITS, type ReportReason } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  Eye,
  Flag,
  Lock,
  ShieldCheck,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { submitReportAction } from "@/app/items/[id]/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Button } from "@/components/ui/button";
import { Dialog, Sheet } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { TextareaField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import { REPORT_REASONS_UI, reportErrorCopy, type ReportReasonMeta } from "@/lib/copy/errors";
import { clearHeaderProfile } from "@/lib/header-profile";
import { runSafeAction } from "@/lib/safe-action";
import { PromptSheet } from "./prompt-sheet";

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
        "flex items-start gap-2.5 rounded-[12px] p-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]",
        isDanger ? "bg-danger-soft" : "bg-warning-soft",
      ].join(" ")}
    >
      <ShieldCheck
        className={["mt-0.5 h-5 w-5 shrink-0", isDanger ? "text-danger" : "text-warning"].join(" ")}
        aria-hidden="true"
      />
      <p className="min-w-0 flex-1">{reason.notice}</p>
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
    <div
      className="flex flex-col overflow-hidden rounded-[12px] border border-border"
      role="radiogroup"
      aria-label="เหตุผลการรายงาน"
    >
      {REPORT_REASONS_UI.map((reason, index) => {
        const checked = selectedReason === reason.value;
        return (
          <label
            key={reason.value}
            className={[
              "flex cursor-pointer items-start gap-3 px-3.5 py-3 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-primary",
              index > 0 ? "border-t border-border" : "",
              checked ? "bg-primary-soft" : "bg-surface hover:bg-surface-muted",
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
                "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface transition-colors",
                checked ? "border-2 border-primary" : "border-[1.5px] border-text-subtle",
              ].join(" ")}
              aria-hidden="true"
            >
              {checked ? <span className="h-2.5 w-2.5 rounded-full bg-primary" /> : null}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={[
                  "block text-[15px] leading-[24px] font-medium",
                  checked ? "text-primary" : "text-text",
                ].join(" ")}
              >
                {reason.label}
              </span>
              <span className="mt-0.5 block text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                {reason.subtitle}
              </span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

function AnonymityNote() {
  return (
    <p className="flex items-center gap-2 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
      <Lock className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
      ผู้ขายจะไม่เห็นว่าใครเป็นผู้รายงาน
    </p>
  );
}

const NEXT_STEPS = [
  { icon: Lock, text: "ผู้ขายจะไม่รู้ว่าใครเป็นผู้รายงาน" },
  { icon: ShieldCheck, text: "หากพบการละเมิด ผู้ดูแลจะลบประกาศหรือระงับบัญชีผู้ขาย" },
  { icon: Eye, text: "ประกาศที่ถูกลบจะหายไปจากตลาด เราไม่ส่งผลการตรวจสอบกลับมา" },
] as const;

function ReportSubmittedSheet({ open, onDone }: { open: boolean; onDone: () => void }) {
  return (
    <PromptSheet
      open={open}
      onClose={onDone}
      icon={<Check className="h-7 w-7 stroke-[2.5]" />}
      tone="success"
      title="ส่งรายงานแล้ว ขอบคุณ"
      description="ผู้ดูแลจะตรวจสอบประกาศนี้ ระหว่างนี้อย่าโอนเงินให้ผู้ขายรายนี้"
    >
      <div className="flex w-full flex-col gap-2.5 rounded-[12px] bg-bg p-3.5 text-left">
        <p className="text-[15px] leading-[24px] font-medium text-text">สิ่งที่จะเกิดขึ้นต่อไป</p>
        <ul className="flex flex-col gap-2.5 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
          {NEXT_STEPS.map(({ icon: Icon, text }) => (
            <li key={text} className="flex items-start gap-2.5">
              <Icon className="mt-px h-[18px] w-[18px] shrink-0 text-text-muted" aria-hidden="true" />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </div>
      <Button variant="primary" size="lg" fullWidth onClick={onDone}>
        กลับไปดูประกาศ
      </Button>
    </PromptSheet>
  );
}

const ALREADY_REPORTED_TOAST = "คุณรายงานประกาศนี้ไปแล้ว";

export function ReportFlow({
  itemId,
  open,
  signedInHint,
  alreadyReported,
  onClose,
  onMarkedReported,
}: ReportFlowProps) {
  const router = useRouter();
  const { isOffline } = useSiteStatus();
  const { showToast } = useToast();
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
  const counter = `${detailsLen}/${LIMITS.reportDetailsMaxChars}`;

  // On phones a repeat report is a toast at the top plus the line under the contact card
  // (Figma 5.6), not a sheet. Desktop shows it in the dialog instead.
  const toastAlreadyReported = open && view === "already_reported" && !isDesktop;
  useEffect(() => {
    if (!toastAlreadyReported) return;
    showToast(ALREADY_REPORTED_TOAST, { tone: "alert" });
    onClose();
  }, [toastAlreadyReported, showToast, onClose]);

  async function handleSubmit() {
    if (!selectedReason || submitting || detailsTooLong) return;
    if (isOffline) {
      setErrorMessage(reportErrorCopy("OFFLINE"));
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    const res = await runSafeAction(() =>
      submitReportAction(itemId, {
        reason: selectedReason,
        details: details.trim() ? details : undefined,
      }),
    );
    setSubmitting(false);

    if (res.ok) {
      onMarkedReported();
      setView("submitted");
      return;
    }

    if (res.code === "UNAUTHENTICATED") {
      clearHeaderProfile();
      setView("login");
      return;
    }

    if (res.code === "POLICY_ACK_REQUIRED") {
      onClose();
      router.push(`/welcome?next=${encodeURIComponent(`/items/${itemId}?report=1`)}`);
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
      <PromptSheet
        open={open}
        onClose={onClose}
        icon={<Flag className="h-[26px] w-[26px]" />}
        tone="danger"
        title="เข้าสู่ระบบเพื่อรายงานประกาศ"
        description="ต้องเข้าสู่ระบบก่อน เพื่อป้องกันการกลั่นแกล้งผู้ขาย ผู้ขายจะไม่เห็นว่าใครเป็นผู้รายงาน"
      >
        <GoogleSignInButton href={returnHref} disabled={isOffline} />
        <Button variant="ghost" size="lg" fullWidth onClick={onClose}>
          ไว้ทีหลัง
        </Button>
      </PromptSheet>
    );
  }

  if (view === "submitted") {
    return <ReportSubmittedSheet open={open} onDone={onClose} />;
  }

  if (view === "already_reported") {
    if (!isDesktop) return null;
    return (
      <PromptSheet
        open={open}
        onClose={onClose}
        icon={<ShieldCheck className="h-[26px] w-[26px]" />}
        tone="info"
        title={ALREADY_REPORTED_TOAST}
        description="ผู้ดูแลกำลังตรวจสอบประกาศนี้"
      >
        <Button variant="primary" size="lg" fullWidth onClick={onClose}>
          ตกลง
        </Button>
      </PromptSheet>
    );
  }

  const errorBox = errorMessage ? (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p>{errorMessage}</p>
    </div>
  ) : null;

  function detailsField(id: string) {
    return (
      <TextareaField
        id={id}
        label="รายละเอียดเพิ่มเติม (ไม่บังคับ)"
        placeholder="เช่น ขอโอนมัดจำก่อนนัดเจอ ไม่ยอมให้นัดรับ..."
        value={details}
        onChange={(e) => {
          setDetails(e.target.value);
          setErrorMessage(null);
        }}
        rows={3}
        className="min-h-[112px]"
        helperText={counter}
        error={detailsTooLong ? reportErrorCopy("VALIDATION_FAILED") : undefined}
      />
    );
  }

  if (isDesktop) {
    // Desktop: both steps in one dialog (Figma 5.9)
    return (
      <Dialog
        open={open}
        onClose={onClose}
        title="รายงานประกาศ"
        subtitle="เลือกเหตุผลที่ตรงที่สุด แล้วเพิ่มรายละเอียดได้ถ้าต้องการ"
        titleSize="lg"
        maxWidthClass="max-w-[560px]"
        paddingClass="p-7"
      >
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

          {detailsField(detailsId)}

          {errorBox}

          <AnonymityNote />

          <div className="flex items-center justify-end gap-2.5">
            <Button variant="ghost" size="lg" onClick={onClose} disabled={submitting}>
              ยกเลิก
            </Button>
            <Button
              variant="danger"
              size="lg"
              loading={submitting}
              disabled={!selectedReason || detailsTooLong || isOffline}
              onClick={() => void handleSubmit()}
            >
              ส่งรายงาน
            </Button>
          </div>
        </div>
      </Dialog>
    );
  }

  // Mobile: two-step bottom sheet (Figma 5.3 -> 5.4)
  return (
    <Sheet
      open={open}
      onClose={onClose}
      ariaLabel="รายงานประกาศ"
      hideCloseButton
      headerDivider={false}
      footerDivider={false}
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
          <div className="flex flex-col gap-4">
            <AnonymityNote />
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
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {view === "step2" ? (
            <button
              type="button"
              onClick={() => {
                setView("step1");
                setErrorMessage(null);
              }}
              aria-label="ย้อนกลับไปเลือกเหตุผล"
              className="-ml-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
          ) : null}
          <div className="min-w-0">
            <h2 className="text-[20px] leading-[30px] font-semibold text-text">รายงานประกาศ</h2>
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
          className="-mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <X className="h-6 w-6" aria-hidden="true" />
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
        <div className="flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3 rounded-[12px] bg-bg px-3.5 py-3">
            <div className="min-w-0">
              <p className="text-[12px] leading-[18px] text-text-muted">เหตุผล</p>
              <p className="truncate text-[15px] leading-[24px] font-medium text-text">
                {selectedMeta.label}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setView("step1");
                setErrorMessage(null);
              }}
              className="shrink-0 text-[13px] leading-[18px] font-medium text-primary hover:underline cursor-pointer"
            >
              เปลี่ยน
            </button>
          </div>

          <SafetyNoticeBox reason={selectedMeta} />

          {detailsField(`${detailsId}-mobile`)}

          {errorBox}
        </div>
      ) : null}
    </Sheet>
  );
}
