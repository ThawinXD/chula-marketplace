"use client";

import {
  LIMITS,
  NotificationEmailRequestSchema,
  type NotificationEmailState,
} from "@chula-marketplace/shared";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  removeNotificationEmailAction,
  requestNotificationEmailAction,
  verifyNotificationEmailAction,
} from "@/app/me/notifications/actions";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/text-field";
import { useToast } from "@/components/ui/toast";
import {
  NOTIFICATION_EMAIL_SEND_FAILED_COPY,
  notificationEmailErrorCopy,
} from "@/lib/copy/errors";
import { clearHeaderProfile } from "@/lib/header-profile";

type View = "current" | "address" | "code";
type PendingAction = null | "request" | "verify" | "resend" | "remove";

const THAI_DIGIT_START = 0x0e50;
const THAI_DIGIT_END = 0x0e59;

/** Converts Thai numerals to ASCII digits, removes everything else, and keeps the first 6. */
export function normalizeCodeInput(raw: string): string {
  let ascii = "";
  for (const ch of raw) {
    const code = ch.charCodeAt(0);
    if (code >= THAI_DIGIT_START && code <= THAI_DIGIT_END) {
      ascii += String(code - THAI_DIGIT_START);
    } else if (code >= 0x30 && code <= 0x39) {
      ascii += ch;
    }
    if (ascii.length === 6) break;
  }
  return ascii;
}

function viewFromState(state: NotificationEmailState): View {
  if (state.pending?.sendFailed) return "address";
  if (state.pending) return "code";
  return "current";
}

export function NotificationEmailCard({
  googleEmail,
  initial,
  isOffline,
  initialNowMs,
}: {
  googleEmail: string | null;
  initial: NotificationEmailState;
  isOffline: boolean;
  initialNowMs?: number;
}) {
  const router = useRouter();
  const { showToast } = useToast();
  const emailInputId = useId();
  const codeInputId = useId();
  const emailInputRef = useRef<HTMLInputElement>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const initialView = viewFromState(initial);
  const [prevInitial, setPrevInitial] = useState(initial);
  const [state, setState] = useState<NotificationEmailState>(initial);
  const [view, setView] = useState<View>(initialView);
  const [emailInput, setEmailInput] = useState(() => initial.pending?.email ?? "");
  const [addressError, setAddressError] = useState<string | null>(() =>
    initial.pending?.sendFailed ? NOTIFICATION_EMAIL_SEND_FAILED_COPY : null,
  );
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction>(null);
  // The countdown runs on the server's clock, because the device's clock can be minutes off.
  const [nowMs, setNowMs] = useState(() => initialNowMs ?? Date.now());
  const serverOffsetRef = useRef(0);
  const syncedNowRef = useRef<number | undefined>(undefined);

  // Must stay above the countdown effect, which reads the offset.
  useEffect(() => {
    if (initialNowMs === undefined || syncedNowRef.current === initialNowMs) return;
    syncedNowRef.current = initialNowMs;
    serverOffsetRef.current = initialNowMs - Date.now();
  }, [initialNowMs]);

  /** A code was just requested, so the server's time is the start of the new wait. */
  function syncClockFromRequest(next: NotificationEmailState) {
    const resendAt = next.pending ? Date.parse(next.pending.resendAvailableAt) : Number.NaN;
    if (!Number.isFinite(resendAt)) return;
    const serverNow = resendAt - LIMITS.emailCodeResendSeconds * 1000;
    serverOffsetRef.current = serverNow - Date.now();
    setNowMs(serverNow);
  }

  if (initial !== prevInitial) {
    setPrevInitial(initial);
    setState(initial);
    if (initial.pending?.sendFailed) {
      setEmailInput(initial.pending.email);
      setAddressError(NOTIFICATION_EMAIL_SEND_FAILED_COPY);
      setCodeInput("");
      setCodeError(null);
      setView("address");
    } else if (initial.pending) {
      // Keep the current view and any digits already typed.
    } else if (view === "code") {
      if (initial.address && initial.address === state.pending?.email) {
        setEmailInput("");
        setAddressError(null);
        setCodeInput("");
        setCodeError(null);
        setView("current");
      } else {
        setEmailInput(state.pending?.email ?? "");
        setAddressError(notificationEmailErrorCopy("EMAIL_CODE_EXPIRED"));
        setCodeInput("");
        setCodeError(null);
        setView("address");
      }
    }
  }

  const prevViewRef = useRef<View>(initialView);
  useEffect(() => {
    if (prevViewRef.current === view) return;
    prevViewRef.current = view;
    if (view === "address") {
      emailInputRef.current?.focus();
    } else if (view === "code") {
      codeInputRef.current?.focus();
    }
  }, [view]);

  const pendingRefreshKey = state.pending
    ? `${state.pending.email}|${state.pending.resendAvailableAt}`
    : null;

  useEffect(() => {
    if (view !== "code" || isOffline || !pendingRefreshKey) return;
    let refreshed = false;
    const onVisibilityChange = () => {
      if (!refreshed && document.visibilityState === "visible") {
        refreshed = true;
        router.refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [view, isOffline, pendingRefreshKey, router]);

  const targetMs =
    view === "code" && state.pending ? Date.parse(state.pending.resendAvailableAt) : Number.NaN;
  const resendSecondsLeft =
    Number.isFinite(targetMs) && targetMs > nowMs
      ? Math.max(0, Math.ceil((targetMs - nowMs) / 1000))
      : 0;

  useEffect(() => {
    if (!Number.isFinite(targetMs)) return;
    const serverNow = () => Date.now() + serverOffsetRef.current;
    if (targetMs <= serverNow()) {
      const timeoutId = window.setTimeout(() => {
        setNowMs(serverNow());
      }, 0);
      return () => window.clearTimeout(timeoutId);
    }
    const id = window.setInterval(() => {
      const now = serverNow();
      setNowMs(now);
      if (now >= targetMs) {
        window.clearInterval(id);
      }
    }, 1000);
    return () => window.clearInterval(id);
  }, [targetMs]);

  const busy = pendingAction !== null;
  const activeEmail = state.address ?? googleEmail ?? "—";
  const pendingEmail = state.pending?.email ?? emailInput;

  function redirectToLogin() {
    clearHeaderProfile();
    router.push("/login?next=%2Fme%2Fnotifications%3Ftab%3Demail");
  }

  function handleStartChange() {
    setEmailInput("");
    setAddressError(null);
    setCodeInput("");
    setCodeError(null);
    setView("address");
  }

  function handleCancelAddress() {
    setAddressError(null);
    setView("current");
  }

  function handleUseOtherEmail() {
    setEmailInput("");
    setAddressError(null);
    setCodeInput("");
    setCodeError(null);
    setView("address");
  }

  async function handleRequestSubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || isOffline) return;

    const parsed = NotificationEmailRequestSchema.safeParse({ email: emailInput });
    if (!parsed.success) {
      setAddressError(notificationEmailErrorCopy("VALIDATION_FAILED"));
      return;
    }

    setPendingAction("request");
    setAddressError(null);
    try {
      const res = await requestNotificationEmailAction(parsed.data.email);
      if (res.ok) {
        setState(res.state);
        syncClockFromRequest(res.state);
        setEmailInput(res.state.pending?.email ?? parsed.data.email);
        setCodeInput("");
        setCodeError(null);
        setView("code");
        return;
      }
      if (res.code === "UNAUTHENTICATED") {
        redirectToLogin();
        return;
      }
      setAddressError(
        notificationEmailErrorCopy(res.code, {
          attemptsLeft: res.attemptsLeft,
          retryAfterSec: res.retryAfterSec,
        }),
      );
    } catch {
      setAddressError(notificationEmailErrorCopy("OFFLINE"));
    } finally {
      setPendingAction(null);
    }
  }

  async function handleVerifySubmit(e: FormEvent) {
    e.preventDefault();
    if (busy || isOffline || codeInput.length !== 6) return;

    setPendingAction("verify");
    setCodeError(null);
    try {
      const res = await verifyNotificationEmailAction(codeInput);
      if (res.ok) {
        setState(res.state);
        setEmailInput("");
        setAddressError(null);
        setCodeInput("");
        setCodeError(null);
        setView("current");
        showToast("เปลี่ยนอีเมลรับการแจ้งเตือนแล้ว");
        return;
      }
      if (res.code === "UNAUTHENTICATED") {
        redirectToLogin();
        return;
      }
      if (res.code === "EMAIL_CODE_EXPIRED") {
        const failedEmail = state.pending?.email ?? emailInput;
        setState((prev) => ({ ...prev, pending: null }));
        setEmailInput(failedEmail);
        setAddressError(notificationEmailErrorCopy("EMAIL_CODE_EXPIRED"));
        setCodeInput("");
        setCodeError(null);
        setView("address");
        return;
      }
      setCodeError(
        notificationEmailErrorCopy(res.code, {
          attemptsLeft: res.attemptsLeft,
          retryAfterSec: res.retryAfterSec,
          verifying: true,
        }),
      );
    } catch {
      setCodeError(notificationEmailErrorCopy("OFFLINE"));
    } finally {
      setPendingAction(null);
    }
  }

  async function handleResend() {
    if (busy || isOffline || resendSecondsLeft > 0 || !pendingEmail) return;

    setPendingAction("resend");
    setCodeError(null);
    try {
      const res = await requestNotificationEmailAction(pendingEmail);
      if (res.ok) {
        setState(res.state);
        syncClockFromRequest(res.state);
        setCodeInput("");
        setCodeError(null);
        return;
      }
      if (res.code === "UNAUTHENTICATED") {
        redirectToLogin();
        return;
      }
      setCodeError(
        notificationEmailErrorCopy(res.code, {
          attemptsLeft: res.attemptsLeft,
          retryAfterSec: res.retryAfterSec,
        }),
      );
    } catch {
      setCodeError(notificationEmailErrorCopy("OFFLINE"));
    } finally {
      setPendingAction(null);
    }
  }

  async function handleRemove() {
    if (busy || isOffline) return;

    setPendingAction("remove");
    try {
      const res = await removeNotificationEmailAction();
      if (res.ok) {
        setState(res.state);
        showToast("กลับไปใช้อีเมล Google แล้ว");
        return;
      }
      if (res.code === "UNAUTHENTICATED") {
        redirectToLogin();
        return;
      }
      showToast(notificationEmailErrorCopy(res.code, { retryAfterSec: res.retryAfterSec }), {
        tone: "alert",
      });
    } catch {
      showToast(notificationEmailErrorCopy("OFFLINE"), { tone: "alert" });
    } finally {
      setPendingAction(null);
    }
  }

  if (view === "address") {
    return (
      <form noValidate onSubmit={(e) => void handleRequestSubmit(e)} className="flex flex-col gap-3">
        <TextField
          ref={emailInputRef}
          id={emailInputId}
          type="email"
          autoComplete="email"
          label="อีเมลที่ต้องการรับการแจ้งเตือน"
          helperText="เราจะส่งรหัส 6 หลักไปยืนยันก่อนเริ่มใช้"
          error={addressError ?? undefined}
          value={emailInput}
          onChange={(e) => {
            setEmailInput(e.target.value);
            if (addressError) setAddressError(null);
          }}
          disabled={busy}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={pendingAction === "request"}
            disabled={isOffline || busy}
          >
            ส่งรหัสยืนยัน
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={isOffline || busy}
            onClick={handleCancelAddress}
          >
            ยกเลิก
          </Button>
        </div>
      </form>
    );
  }

  if (view === "code") {
    return (
      <form noValidate onSubmit={(e) => void handleVerifySubmit(e)} className="flex flex-col gap-3">
        <p className="break-words text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
          กำลังส่งรหัสไปที่ {pendingEmail} ระหว่างนี้ยังส่งการแจ้งเตือนไปที่อีเมลเดิม
        </p>

        <TextField
          ref={codeInputRef}
          id={codeInputId}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          label="รหัสยืนยัน"
          helperText="ไม่พบอีเมล? ลองดูในโฟลเดอร์สแปม"
          error={codeError ?? undefined}
          value={codeInput}
          onChange={(e) => {
            setCodeInput(normalizeCodeInput(e.target.value));
            if (codeError) setCodeError(null);
          }}
          disabled={busy}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={pendingAction === "verify"}
            disabled={isOffline || busy || codeInput.length !== 6}
          >
            ยืนยัน
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            disabled={isOffline || busy}
            onClick={handleUseOtherEmail}
          >
            ใช้อีเมลอื่น
          </Button>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          loading={pendingAction === "resend"}
          disabled={isOffline || busy || resendSecondsLeft > 0}
          onClick={() => void handleResend()}
          className="self-start px-0! hover:bg-transparent hover:underline disabled:no-underline"
        >
          {resendSecondsLeft > 0
            ? `ส่งอีกครั้งได้ใน ${resendSecondsLeft} วินาที`
            : "ส่งรหัสอีกครั้ง"}
        </Button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
          ส่งไปที่
        </p>
        <p className="break-all text-[15px] leading-[24px] font-medium text-text">{activeEmail}</p>
        {!state.address ? (
          <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            (อีเมลบัญชี Google)
          </p>
        ) : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          disabled={isOffline || busy}
          onClick={handleStartChange}
        >
          เปลี่ยนอีเมล
        </Button>
        {state.address !== null ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            loading={pendingAction === "remove"}
            disabled={isOffline || busy}
            onClick={() => void handleRemove()}
          >
            กลับไปใช้อีเมล Google
          </Button>
        ) : null}
      </div>
    </div>
  );
}
