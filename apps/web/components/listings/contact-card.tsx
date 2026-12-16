"use client";

import type { ContactLinks, ContactReveal, ContactState, ErrorCode } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  ExternalLink,
  Lock,
  MessageCircle,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { endListingAction } from "@/app/me/listings/actions";
import { useSiteStatus } from "@/components/layout/status-provider";
import {
  FacebookIcon,
  InstagramIcon,
  LineIcon,
} from "@/components/ui/brand-icons";
import { Button, buttonClasses } from "@/components/ui/button";
import { ConfirmDialog, Sheet } from "@/components/ui/dialog";
import { GoogleSignInButton } from "@/components/ui/google-sign-in-button";
import { useToast } from "@/components/ui/toast";
import { contactErrorCopy, myListingsErrorCopy } from "@/lib/copy/errors";
import { useOptionalItemViewer } from "./item-viewer-context";

type CardStatus =
  | { kind: "guest" }
  | { kind: "loading" }
  | { kind: "ready"; remainingToday: number }
  | { kind: "revealed"; links: ContactLinks; remainingToday: number }
  | { kind: "owner"; links: ContactLinks }
  | { kind: "error"; code: ErrorCode | "OFFLINE" | "UNKNOWN"; retryAfterSec?: number };

const emptySubscribe = () => () => {};

function hasSignedInHint(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie.split(";").some((entry) => entry.trim().startsWith("__Host-signed-in=1"));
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

function ContactLinksList({ links }: { links: ContactLinks }) {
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
    <div className="flex flex-col gap-2.5">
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

export function ContactCard({ itemId }: { itemId: string }) {
  const router = useRouter();
  const { showToast } = useToast();
  const { isOffline } = useSiteStatus();
  const viewer = useOptionalItemViewer();
  const signedInHint = useSyncExternalStore(emptySubscribe, hasSignedInHint, () => false);
  const [fetched, setFetched] = useState<{ itemId: string; status: CardStatus } | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [loginSheetOpen, setLoginSheetOpen] = useState(false);
  const [limitSheetMessage, setLimitSheetMessage] = useState<string | null>(null);
  const [confirmSoldOpen, setConfirmSoldOpen] = useState(false);
  const [markingSold, setMarkingSold] = useState(false);
  const [ownerActionError, setOwnerActionError] = useState<string | null>(null);

  const returnPath = `/items/${itemId}`;
  const googleStartHref = `/api/auth/google/start?next=${encodeURIComponent(returnPath)}`;

  const state: CardStatus =
    fetched && fetched.itemId === itemId
      ? fetched.status
      : signedInHint
        ? { kind: "loading" }
        : { kind: "guest" };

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
        setFetched({ itemId, status: { kind: "error", code: "OFFLINE" } });
        setViewerRole?.({ contactLoaded: true, isOwner: false });
      });

    return () => {
      active = false;
    };
  }, [itemId, signedInHint, setViewerRole]);

  async function handleReveal() {
    if (isOffline) {
      setState({ kind: "error", code: "OFFLINE" });
      return;
    }
    setRevealing(true);
    try {
      const res = await fetch(`/api/items/${encodeURIComponent(itemId)}/contact`, {
        cache: "no-store",
      });
      const retryHeader = res.headers.get("retry-after");
      const retryAfterSec = retryHeader ? Number(retryHeader) : undefined;
      const body = (await res.json().catch(() => null)) as
        | ContactReveal
        | { error?: { code?: ErrorCode }; retryAfterSec?: number }
        | null;

      if (res.status === 401) {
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
          setLimitSheetMessage(contactErrorCopy("RATE_LIMITED", secs));
          return;
        }
        setState({ kind: "error", code, retryAfterSec: secs });
        return;
      }

      setState({
        kind: "revealed",
        links: body.links,
        remainingToday: body.remainingToday,
      });
    } catch {
      setState({ kind: "error", code: "OFFLINE" });
    } finally {
      setRevealing(false);
    }
  }

  async function handleConfirmSold() {
    if (markingSold || isOffline) return;
    setMarkingSold(true);
    setOwnerActionError(null);
    const res = await endListingAction(itemId, "SOLD");
    setMarkingSold(false);
    setConfirmSoldOpen(false);

    if (res.ok) {
      showToast("ปิดประกาศแล้ว (ขายแล้ว)");
      router.push("/me/listings?tab=ended");
      router.refresh();
      return;
    }

    if (res.code === "UNAUTHENTICATED") {
      setLoginSheetOpen(true);
      return;
    }
    setOwnerActionError(myListingsErrorCopy(res.code, { action: "end" }));
  }

  const showMobileActionBar = state.kind !== "revealed";

  return (
    <>
      <div className="flex flex-col md:gap-4">
        <div className="flex flex-col gap-3 bg-surface px-4 pt-4 pb-6 md:gap-4 md:bg-transparent md:p-0">
          <section className="flex flex-col gap-2.5 rounded-[14px] bg-surface-muted p-4 md:gap-3 md:rounded-[16px] md:border md:border-border md:bg-surface md:p-6">
            <div className="flex items-center gap-2">
              {state.kind === "guest" ? (
                <Lock className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              ) : state.kind === "ready" || state.kind === "loading" ? (
                <MessageCircle className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              ) : state.kind === "owner" ? (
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
                  กดปุ่มด้านล่างเพื่อดู LINE, Instagram หรือ Facebook ของผู้ขาย
                  เปิดดูประกาศเดิมซ้ำภายใน 24 ชั่วโมงไม่นับเพิ่ม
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
                  <p className="text-center text-[15px] leading-[22px] text-text-muted">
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
                    className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-2.5 text-[13px] leading-[20px] text-danger"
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
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    fullWidth
                    disabled={isOffline}
                    onClick={() => void handleReveal()}
                  >
                    ลองใหม่
                  </Button>
                )}
              </div>
            ) : null}
          </section>

          {state.kind === "owner" ? (
            <div className="hidden grid-cols-2 gap-3 md:grid">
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
            </div>
          ) : null}

          <div
            className={[
              "items-start gap-2.5 rounded-[12px] bg-warning-soft px-3.5 py-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]",
              state.kind === "owner" ? "hidden md:flex" : "flex",
            ].join(" ")}
          >
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
            <p>
              <span className="md:hidden">
                ตรวจสอบสินค้าที่หอก่อนโอนเงินผ่านพร้อมเพย์ทุกครั้ง แพลตฟอร์มนี้ไม่รับชำระเงิน
              </span>
              <span className="hidden md:inline">
                นัดดูของจริงที่หอก่อนโอนเงินผ่านพร้อมเพย์ทุกครั้ง แพลตฟอร์มนี้ไม่รับชำระเงิน
              </span>
            </p>
          </div>
        </div>

        {showMobileActionBar ? (
          <div className="sticky bottom-0 z-20 border-t border-border bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] md:hidden">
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
            ) : state.kind === "ready" ? (
              <div className="flex flex-col gap-1.5">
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
                <p className="text-center text-[12px] leading-[18px] text-text-muted">
                  {isOffline
                    ? contactErrorCopy("OFFLINE")
                    : `วันนี้ดูช่องทางติดต่อได้อีก ${state.remainingToday} ครั้ง`}
                </p>
              </div>
            ) : state.kind === "owner" ? (
              <div className="grid grid-cols-2 gap-3">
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
              </div>
            ) : (
              <Button
                variant="secondary"
                size="lg"
                fullWidth
                disabled={isOffline}
                onClick={() => void handleReveal()}
              >
                ลองใหม่
              </Button>
            )}
          </div>
        ) : null}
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

      {/* Login sheet for guest contact reveal (Figma 2.3) */}
      <Sheet
        open={loginSheetOpen}
        onClose={() => setLoginSheetOpen(false)}
        title="เข้าสู่ระบบเพื่อดูช่องทางติดต่อ"
      >
        <div className="flex flex-col gap-4 pb-2">
          <p className="text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            เราจำกัดการดูช่องทางติดต่อไว้เฉพาะสมาชิกเพื่อป้องกันสแปมและการเก็บข้อมูลผู้ขาย
            หลังเข้าสู่ระบบคุณจะกลับมาที่ประกาศนี้
          </p>
          <GoogleSignInButton href={googleStartHref} disabled={isOffline} />
          <p className="text-center text-[12px] leading-[18px] text-text-subtle md:text-[15px] md:leading-[22px]">
            ยังไม่มีบัญชี? ระบบจะสร้างบัญชีให้อัตโนมัติเมื่อเข้าสู่ระบบครั้งแรก
          </p>
        </div>
      </Sheet>

      {/* Rate limit sheet (Figma 2.5) */}
      <Sheet
        open={Boolean(limitSheetMessage)}
        onClose={() => setLimitSheetMessage(null)}
        title="ดูช่องทางติดต่อครบแล้ววันนี้"
      >
        <div className="flex flex-col gap-4 pb-2">
          <p className="text-[14px] leading-[22px] text-text-muted md:text-[15px] md:leading-[24px]">
            {limitSheetMessage}
          </p>
          <Button variant="secondary" size="lg" fullWidth onClick={() => setLimitSheetMessage(null)}>
            เข้าใจแล้ว
          </Button>
        </div>
      </Sheet>
    </>
  );
}
