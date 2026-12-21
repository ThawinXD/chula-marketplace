"use client";

import type { ContactLinks, ContactReveal, ContactState, ErrorCode } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  BadgeCheck,
  Clock,
  ExternalLink,
  Lock,
  MessageCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { endListingAction } from "@/app/me/listings/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import { Avatar } from "@/components/ui/avatar";
import {
  FacebookIcon,
  InstagramIcon,
  LineIcon,
} from "@/components/ui/brand-icons";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog, Sheet } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { useToast } from "@/components/ui/toast";
import { CONTACT_LIMIT_COPY, contactErrorCopy, myListingsErrorCopy } from "@/lib/copy/errors";
import { clearHeaderProfile, useSignedInHint } from "@/lib/header-profile";
import { runSafeAction } from "@/lib/safe-action";
import { invalidateSearchSuggestions } from "@/lib/search-suggestions-client";
import { ReportMobileFooter, useOptionalItemViewer } from "./item-viewer-context";
import { PromptSheet } from "./prompt-sheet";

type CardStatus =
  | { kind: "guest" }
  | { kind: "loading" }
  | { kind: "ready"; remainingToday: number }
  | { kind: "revealed"; links: ContactLinks; remainingToday: number }
  | { kind: "owner"; links: ContactLinks }
  | {
      kind: "error";
      code: ErrorCode | "OFFLINE" | "UNKNOWN";
      retryAfterSec?: number;
      failedOp?: "state" | "reveal";
    };

export interface ContactSeller {
  displayName: string;
  avatarUrl: string | null;
  verified: boolean;
}

/** Below this width the revealed contacts open in a bottom sheet; above it they stay in the card. */
function isDesktopViewport(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(min-width: 768px)").matches;
}

export function formatContactDisplay(platform: "line" | "instagram" | "facebook", raw: string): string {
  try {
    const url = new URL(raw);
    if (platform === "line") {
      if (url.hostname.toLowerCase() === "line.me") {
        const tiMatch = /^\/ti\/p\/~(.+)$/i.exec(url.pathname) ?? /^\/ti\/p\/(.+)$/i.exec(url.pathname);
        if (tiMatch?.[1]) return decodeURIComponent(tiMatch[1]);
      }
      const cleanPath = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
      return `${url.hostname.replace(/^www\./i, "")}${cleanPath}`;
    }

    if (platform === "instagram") {
      const segments = url.pathname.split("/").filter(Boolean);
      if (segments[0]) {
        const handle = decodeURIComponent(segments[0]).replace(/^@/, "");
        return `@${handle}`;
      }
    }

    const host = url.hostname.replace(/^www\./i, "");
    const cleanPath = url.pathname === "/" ? "" : url.pathname.replace(/\/$/, "");
    return `${host}${cleanPath}${url.search}`;
  } catch {
    return raw;
  }
}

const CHANNEL_STYLE = {
  line: {
    label: "LINE",
    badgeClass: "bg-success-soft text-success",
    icon: LineIcon,
  },
  instagram: {
    label: "Instagram",
    badgeClass: "bg-primary-soft text-primary",
    icon: InstagramIcon,
  },
  facebook: {
    label: "Facebook",
    badgeClass: "bg-info-soft text-info",
    icon: FacebookIcon,
  },
} as const;

function ContactLinksList({
  links,
  className = "gap-2.5",
}: {
  links: ContactLinks;
  className?: string;
}) {
  const entries: Array<{
    key: "line" | "instagram" | "facebook";
    label: string;
    value: string;
    href: string;
  }> = [];

  if (links.line) {
    entries.push({
      key: "line",
      label: CHANNEL_STYLE.line.label,
      value: formatContactDisplay("line", links.line),
      href: links.line,
    });
  }
  if (links.instagram) {
    entries.push({
      key: "instagram",
      label: CHANNEL_STYLE.instagram.label,
      value: formatContactDisplay("instagram", links.instagram),
      href: links.instagram,
    });
  }
  if (links.facebook) {
    entries.push({
      key: "facebook",
      label: CHANNEL_STYLE.facebook.label,
      value: formatContactDisplay("facebook", links.facebook),
      href: links.facebook,
    });
  }

  return (
    <div className={["flex flex-col", className].join(" ")}>
      {entries.map((entry) => {
        const style = CHANNEL_STYLE[entry.key];
        const Icon = style.icon;
        return (
          <a
            key={entry.key}
            href={entry.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-3 rounded-[12px] border border-border bg-surface px-3.5 py-3 hover:bg-surface-muted transition-colors"
          >
            <span
              className={[
                "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full md:h-9 md:w-9",
                style.badgeClass,
              ].join(" ")}
              aria-hidden="true"
            >
              <Icon className="h-[18px] w-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                {entry.label}
              </span>
              <span className="block truncate text-[15px] leading-[24px] font-medium text-text">
                {entry.value}
              </span>
            </span>
            <ExternalLink className="h-[18px] w-[18px] shrink-0 text-text-muted" aria-hidden="true" />
          </a>
        );
      })}
    </div>
  );
}

function HiddenContactRows() {
  const widths = ["w-3/4", "w-1/2", "w-2/3"] as const;
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {widths.map((wClass) => (
        <div key={wClass} className="flex h-7 items-center gap-2.5">
          <span className="h-7 w-7 shrink-0 rounded-full bg-border/80 md:bg-surface-muted" />
          <span className={`h-2.5 rounded-full bg-border/80 md:bg-surface-muted ${wClass}`} />
        </div>
      ))}
    </div>
  );
}

function SafetyWarning({ variant }: { variant: "card" | "sheet" }) {
  return (
    <div className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft p-3 text-[13px] leading-[20px] text-text md:px-3.5 md:text-[15px] md:leading-[22px]">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
      {variant === "sheet" ? (
        <p>นัดดูของจริงที่หอก่อนโอนเงินผ่านพร้อมเพย์ แพลตฟอร์มนี้ไม่รับชำระเงินและไม่รับประกันการซื้อขาย</p>
      ) : (
        <p>
          <span className="md:hidden">
            ตรวจสอบสินค้าที่หอก่อนโอนเงินผ่านพร้อมเพย์ทุกครั้ง แพลตฟอร์มนี้ไม่รับชำระเงิน
          </span>
          <span className="hidden md:inline">
            นัดดูของจริงที่หอก่อนโอนเงินผ่านพร้อมเพย์ทุกครั้ง แพลตฟอร์มนี้ไม่รับชำระเงิน
          </span>
        </p>
      )}
    </div>
  );
}

export function ContactCard({ itemId, seller }: { itemId: string; seller?: ContactSeller }) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();
  const viewer = useOptionalItemViewer();
  const signedInHint = useSignedInHint();
  const [fetched, setFetched] = useState<{ itemId: string; status: CardStatus } | null>(null);
  const [stateAttempt, setStateAttempt] = useState(0);
  const [revealing, setRevealing] = useState(false);
  const [loginSheetOpen, setLoginSheetOpen] = useState(false);
  const [contactsSheetOpen, setContactsSheetOpen] = useState(false);
  const [limitSheet, setLimitSheet] = useState<{ retryAfterSec?: number } | null>(null);
  const [confirmSoldOpen, setConfirmSoldOpen] = useState(false);
  const [markingSold, setMarkingSold] = useState(false);
  const [ownerActionError, setOwnerActionError] = useState<string | null>(null);
  const [prevSignedInHint, setPrevSignedInHint] = useState(signedInHint);

  if (prevSignedInHint !== signedInHint) {
    setPrevSignedInHint(signedInHint);
    setFetched(null);
    if (!signedInHint) {
      setContactsSheetOpen(false);
      setLimitSheet(null);
      setConfirmSoldOpen(false);
      setOwnerActionError(null);
    }
  }

  const returnPath = `/items/${itemId}`;
  const googleStartHref = `/api/auth/google/start?next=${encodeURIComponent(returnPath)}`;

  const state: CardStatus = !signedInHint
    ? { kind: "guest" }
    : fetched && fetched.itemId === itemId
      ? fetched.status
      : { kind: "loading" };

  function setState(status: CardStatus) {
    setFetched({ itemId, status });
  }

  const setViewerRole = viewer?.setViewerRole;

  useEffect(() => {
    if (!signedInHint) {
      setViewerRole?.({ contactLoaded: true, isOwner: false });
      return;
    }

    let active = true;

    fetch(`/api/items/${encodeURIComponent(itemId)}/contact-state`, {
      cache: "no-store",
    })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          clearHeaderProfile();
          setFetched({ itemId, status: { kind: "guest" } });
          setViewerRole?.({ contactLoaded: true, isOwner: false });
          return;
        }
        const data = (await res.json().catch(() => null)) as
          | ContactState
          | { error?: { code?: ErrorCode }; retryAfterSec?: number }
          | null;

        if (!res.ok || !data || !("state" in data)) {
          const code =
            (data && "error" in data ? data.error?.code : undefined) ??
            (res.status === 404 ? "NOT_FOUND" : res.status >= 500 ? "OFFLINE" : "UNKNOWN");
          setFetched({
            itemId,
            status: {
              kind: "error",
              code,
              retryAfterSec: data && "retryAfterSec" in data ? data.retryAfterSec : undefined,
              failedOp: "state",
            },
          });
          setViewerRole?.({ contactLoaded: true, isOwner: false });
          return;
        }

        if (data.state === "OWNER") {
          setFetched({ itemId, status: { kind: "owner", links: data.links } });
          setViewerRole?.({ contactLoaded: true, isOwner: true });
        } else if (data.state === "REVEALED") {
          setFetched({
            itemId,
            status: {
              kind: "revealed",
              links: data.links,
              remainingToday: data.remainingToday,
            },
          });
          setViewerRole?.({ contactLoaded: true, isOwner: false });
        } else {
          setFetched({
            itemId,
            status: { kind: "ready", remainingToday: data.remainingToday },
          });
          setViewerRole?.({ contactLoaded: true, isOwner: false });
        }
      })
      .catch(() => {
        if (!active) return;
        setFetched({ itemId, status: { kind: "error", code: "OFFLINE", failedOp: "state" } });
        setViewerRole?.({ contactLoaded: true, isOwner: false });
      });

    return () => {
      active = false;
    };
  }, [itemId, signedInHint, setViewerRole, stateAttempt]);

  async function handleReveal() {
    if (isOffline) {
      setState({ kind: "error", code: "OFFLINE", failedOp: "reveal" });
      return;
    }
    setRevealing(true);
    try {
      const res = await fetch(`/api/items/${encodeURIComponent(itemId)}/contact`, {
        method: "POST",
        cache: "no-store",
      });
      const retryHeader = res.headers.get("retry-after");
      const retryAfterSec = retryHeader ? Number(retryHeader) : undefined;
      const body = (await res.json().catch(() => null)) as
        | ContactReveal
        | { error?: { code?: ErrorCode }; retryAfterSec?: number }
        | null;

      if (res.status === 401) {
        clearHeaderProfile();
        setState({ kind: "guest" });
        setLoginSheetOpen(true);
        return;
      }

      if (!res.ok || !body || !("links" in body)) {
        const code =
          (body && "error" in body ? body.error?.code : undefined) ??
          (res.status === 429
            ? "RATE_LIMITED"
            : res.status === 404
              ? "NOT_FOUND"
              : res.status === 403
                ? "CHULA_ACCOUNT_REQUIRED"
                : "OFFLINE");
        const secs =
          (body && "retryAfterSec" in body ? body.retryAfterSec : undefined) ?? retryAfterSec;

        if (code === "RATE_LIMITED") {
          setLimitSheet({ retryAfterSec: secs });
          return;
        }
        setState({ kind: "error", code, retryAfterSec: secs, failedOp: "reveal" });
        return;
      }

      setState({
        kind: "revealed",
        links: body.links,
        remainingToday: body.remainingToday,
      });
      // On phones the links open in a bottom sheet; on desktop the card changes in place.
      if (!isDesktopViewport()) setContactsSheetOpen(true);
    } catch {
      setState({ kind: "error", code: "OFFLINE", failedOp: "reveal" });
    } finally {
      setRevealing(false);
    }
  }

  function retryFailed() {
    if (state.kind === "error" && state.failedOp === "state") {
      setState({ kind: "loading" });
      setStateAttempt((n) => n + 1);
      return;
    }
    void handleReveal();
  }

  async function handleConfirmSold() {
    if (markingSold || isOffline) return;
    setMarkingSold(true);
    setOwnerActionError(null);
    const res = await runSafeAction(() => endListingAction(itemId, "SOLD"));
    setMarkingSold(false);
    setConfirmSoldOpen(false);

    if (res.ok) {
      invalidateSearchSuggestions();
      showToast("ปิดประกาศแล้ว (ขายแล้ว)");
      router.push("/me/listings?tab=ended");
      router.refresh();
      return;
    }

    if (res.code === "UNAUTHENTICATED") {
      clearHeaderProfile();
      setLoginSheetOpen(true);
      return;
    }
    if (res.code === "POLICY_ACK_REQUIRED") {
      router.push(`/welcome?next=${encodeURIComponent(returnPath)}`);
      return;
    }
    setOwnerActionError(myListingsErrorCopy(res.code, { action: "end" }));
  }

  const ownerActions = (
    <>
      <Link
        href={`/items/${itemId}/edit`}
        className={buttonClasses({
          variant: "secondary",
          size: "lg",
          className: isOffline ? "opacity-45 pointer-events-none" : "",
        })}
      >
        แก้ไขประกาศ
      </Link>
      <Button
        variant="primary"
        size="lg"
        disabled={isOffline}
        onClick={() => {
          setOwnerActionError(null);
          setConfirmSoldOpen(true);
        }}
      >
        ขายแล้ว
      </Button>
    </>
  );

  return (
    <>
      <div className="flex flex-col md:gap-4">
        <div className="flex flex-col gap-3 bg-surface p-4 md:gap-4 md:bg-transparent md:p-0">
          <section className="flex flex-col gap-2.5 rounded-[14px] bg-surface-muted p-4 md:gap-3 md:rounded-[16px] md:border md:border-border md:bg-surface md:p-6">
            <div className="flex items-center gap-2">
              {state.kind === "guest" ? (
                <Lock className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              ) : state.kind === "ready" || state.kind === "loading" || state.kind === "owner" ? (
                <MessageCircle
                  className="h-5 w-5 shrink-0 text-primary md:hidden"
                  aria-hidden="true"
                />
              ) : null}
              <h2 className="text-[15px] leading-[24px] font-medium text-text md:text-[16px]">
                {state.kind === "owner" ? "ช่องทางติดต่อของคุณ" : "ช่องทางติดต่อผู้ขาย"}
              </h2>
            </div>

            {state.kind === "guest" ? (
              <>
                <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                  <span className="md:hidden">
                    เข้าสู่ระบบด้วยบัญชี Google เพื่อดู LINE, Instagram หรือ Facebook ของผู้ขาย
                  </span>
                  <span className="hidden md:inline">
                    เข้าสู่ระบบด้วยบัญชี Google เพื่อดู LINE, Instagram หรือ Facebook ของผู้ขาย
                    ไม่ต้องตั้งรหัสผ่าน
                  </span>
                </p>
                <HiddenContactRows />
                <div className="hidden pt-1 md:block">
                  {isOffline ? (
                    <p className="text-center text-[15px] leading-[22px] text-text-muted">
                      {contactErrorCopy("OFFLINE")}
                    </p>
                  ) : null}
                  <GoogleSignInButton href={googleStartHref} disabled={isOffline} />
                </div>
              </>
            ) : null}

            {state.kind === "loading" ? (
              <>
                <HiddenContactRows />
                <div className="hidden pt-1 md:block">
                  <Button variant="primary" size="lg" fullWidth disabled loading>
                    กำลังโหลด…
                  </Button>
                </div>
              </>
            ) : null}

            {state.kind === "ready" ? (
              <>
                <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                  <span className="md:hidden">
                    กดปุ่มด้านล่างเพื่อดู LINE, Instagram หรือ Facebook ของผู้ขาย
                    เปิดดูประกาศเดิมซ้ำภายใน 24 ชั่วโมงไม่นับเพิ่ม
                  </span>
                  <span className="hidden md:inline">
                    กดปุ่มเพื่อดู LINE, Instagram หรือ Facebook ของผู้ขาย
                    เปิดดูประกาศเดิมซ้ำภายใน 24 ชั่วโมงไม่นับเพิ่ม
                  </span>
                </p>
                <HiddenContactRows />
                <div className="hidden pt-1 md:flex md:flex-col md:gap-2.5">
                  <Button
                    variant="primary"
                    size="lg"
                    fullWidth
                    loading={revealing}
                    disabled={isOffline}
                    onClick={() => void handleReveal()}
                  >
                    {revealing ? "กำลังโหลด…" : "ดูช่องทางติดต่อ"}
                  </Button>
                  <p className="text-[15px] leading-[22px] text-text-muted">
                    {isOffline
                      ? contactErrorCopy("OFFLINE")
                      : `วันนี้ดูช่องทางติดต่อได้อีก ${state.remainingToday} ครั้ง`}
                  </p>
                </div>
              </>
            ) : null}

            {state.kind === "revealed" ? (
              <>
                <ContactLinksList links={state.links} />
                <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                  วันนี้ดูช่องทางติดต่อได้อีก {state.remainingToday} ครั้ง
                </p>
              </>
            ) : null}

            {state.kind === "owner" ? (
              <>
                <p className="text-[13px] leading-[20px] text-text-muted md:hidden">
                  ผู้ซื้อที่เข้าสู่ระบบเห็นช่องทางเหล่านี้เมื่อกดดู แก้ไขได้ในหน้าแก้ไขประกาศ
                </p>
                <ContactLinksList links={state.links} />
                <p className="hidden text-[15px] leading-[22px] text-text-muted md:block">
                  ผู้ซื้อที่เข้าสู่ระบบเห็นช่องทางเหล่านี้เมื่อกดดู
                </p>
                {ownerActionError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]"
                  >
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <p>{ownerActionError}</p>
                  </div>
                ) : null}
              </>
            ) : null}

            {state.kind === "error" ? (
              <div className="flex flex-col gap-3">
                <div className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-3 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <p>{contactErrorCopy(state.code, state.retryAfterSec)}</p>
                </div>
                {state.code === "NOT_FOUND" ? (
                  <Link
                    href="/"
                    className={buttonClasses({ variant: "secondary", size: "sm", fullWidth: true })}
                  >
                    ดูประกาศอื่น
                  </Link>
                ) : state.code === "CHULA_ACCOUNT_REQUIRED" ? (
                  <GoogleSignInButton href={googleStartHref} />
                ) : state.code === "POLICY_ACK_REQUIRED" ? (
                  <Link
                    href={`/welcome?next=${encodeURIComponent(returnPath)}`}
                    className={buttonClasses({ variant: "primary", size: "sm", fullWidth: true })}
                  >
                    ยอมรับข้อตกลงและนโยบาย
                  </Link>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    disabled={isOffline}
                    onClick={retryFailed}
                  >
                    ลองใหม่
                  </Button>
                )}
              </div>
            ) : null}
          </section>

          {state.kind === "owner" ? (
            <div className="hidden grid-cols-2 gap-3 md:grid">{ownerActions}</div>
          ) : null}

          <SafetyWarning variant="card" />

          {state.kind !== "owner" ? <ReportMobileFooter /> : null}
        </div>

        {/* Mobile action bar, pinned to the bottom of the screen for the whole page */}
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
          {state.kind === "guest" ? (
            <Button
              variant="primary"
              size="lg"
              fullWidth
              disabled={isOffline}
              onClick={() => setLoginSheetOpen(true)}
            >
              เข้าสู่ระบบเพื่อดูช่องทางติดต่อ
            </Button>
          ) : state.kind === "loading" ? (
            <Button variant="primary" size="lg" fullWidth disabled loading>
              กำลังโหลด…
            </Button>
          ) : state.kind === "ready" || state.kind === "revealed" ? (
            <div className="flex flex-col gap-1.5">
              <Button
                variant="primary"
                size="lg"
                fullWidth
                loading={revealing}
                disabled={state.kind === "ready" && isOffline}
                onClick={() =>
                  state.kind === "revealed" ? setContactsSheetOpen(true) : void handleReveal()
                }
              >
                {revealing ? "กำลังโหลด…" : "ดูช่องทางติดต่อ"}
              </Button>
              <p className="text-center text-[12px] leading-[18px] text-text-muted">
                {state.kind === "ready" && isOffline
                  ? contactErrorCopy("OFFLINE")
                  : `วันนี้ดูช่องทางติดต่อได้อีก ${state.remainingToday} ครั้ง`}
              </p>
            </div>
          ) : state.kind === "owner" ? (
            <div className="grid grid-cols-2 gap-3">{ownerActions}</div>
          ) : state.kind === "error" && state.code === "NOT_FOUND" ? (
            <Link
              href="/"
              className={buttonClasses({ variant: "secondary", size: "lg", fullWidth: true })}
            >
              ดูประกาศอื่น
            </Link>
          ) : state.kind === "error" && state.code === "CHULA_ACCOUNT_REQUIRED" ? (
            <GoogleSignInButton href={googleStartHref} />
          ) : state.kind === "error" && state.code === "POLICY_ACK_REQUIRED" ? (
            <Link
              href={`/welcome?next=${encodeURIComponent(returnPath)}`}
              className={buttonClasses({ variant: "primary", size: "lg", fullWidth: true })}
            >
              ยอมรับข้อตกลงและนโยบาย
            </Link>
          ) : (
            <Button
              variant="secondary"
              size="lg"
              fullWidth
              disabled={isOffline}
              onClick={retryFailed}
            >
              ลองใหม่
            </Button>
          )}
        </div>
      </div>

      {state.kind === "owner" ? (
        <ConfirmDialog
          open={confirmSoldOpen}
          onClose={() => setConfirmSoldOpen(false)}
          onConfirm={() => void handleConfirmSold()}
          title="ทำเครื่องหมายว่าขายแล้ว?"
          description="ประกาศนี้จะถูกซ่อนจากตลาดทันที รูปภาพและช่องทางติดต่อจะถูกลบถาวร ย้อนกลับไม่ได้"
          confirmLabel="ขายแล้ว"
          variant="primary"
          loading={markingSold}
        />
      ) : null}

      {/* Revealed contacts on mobile (Figma 2.2); desktop shows them in the card instead */}
      {state.kind === "revealed" ? (
        <Sheet
          open={contactsSheetOpen}
          onClose={() => setContactsSheetOpen(false)}
          title="ช่องทางติดต่อผู้ขาย"
          titleSize="lg"
          headerDivider={false}
        >
          <div className="flex flex-col gap-4 pb-4">
            {seller ? (
              <div className="flex items-center gap-3">
                <Avatar src={seller.avatarUrl} name={seller.displayName} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] leading-[24px] font-medium text-text">
                    {seller.displayName}
                  </p>
                  {seller.verified ? (
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[12px] leading-[18px] text-primary md:text-[15px] md:leading-[22px]">
                      <BadgeCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>นิสิตจุฬาฯ ยืนยันแล้ว</span>
                    </p>
                  ) : (
                    <p className="mt-0.5 text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
                      สมาชิกตลาดหอ
                    </p>
                  )}
                </div>
              </div>
            ) : null}
            <ContactLinksList links={state.links} className="gap-4" />
            <SafetyWarning variant="sheet" />
            <p className="text-center text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
              วันนี้ดูช่องทางติดต่อได้อีก {state.remainingToday} ครั้ง
            </p>
          </div>
        </Sheet>
      ) : null}

      {/* Login prompt before revealing contacts (Figma 2.3) */}
      <PromptSheet
        open={loginSheetOpen}
        onClose={() => setLoginSheetOpen(false)}
        icon={<Lock className="h-[26px] w-[26px]" />}
        tone="primary"
        title="เข้าสู่ระบบเพื่อดูช่องทางติดต่อ"
        description="ผู้ขายแชร์ LINE, Instagram หรือ Facebook ให้เฉพาะผู้ใช้ที่เข้าสู่ระบบ ใช้เวลาไม่ถึงนาที ไม่ต้องตั้งรหัสผ่าน"
      >
        <GoogleSignInButton href={googleStartHref} disabled={isOffline} />
        <Button variant="ghost" size="lg" fullWidth onClick={() => setLoginSheetOpen(false)}>
          ไว้ทีหลัง
        </Button>
      </PromptSheet>

      {/* Daily reveal limit reached (Figma 2.5) */}
      <PromptSheet
        open={limitSheet !== null}
        onClose={() => setLimitSheet(null)}
        icon={<Clock className="h-[26px] w-[26px]" />}
        tone="warning"
        title={CONTACT_LIMIT_COPY.title}
        description={CONTACT_LIMIT_COPY.body(limitSheet?.retryAfterSec)}
      >
        <Button variant="primary" size="lg" fullWidth onClick={() => setLimitSheet(null)}>
          ตกลง
        </Button>
      </PromptSheet>
    </>
  );
}
