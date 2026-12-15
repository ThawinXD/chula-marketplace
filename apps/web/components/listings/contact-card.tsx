"use client";

import type { ContactLinks, ContactReveal, ContactState, ErrorCode } from "@chula-marketplace/shared";
import {
  AlertTriangle,
  Check,
  ExternalLink,
  Lock,
  Pencil,
  ShieldAlert,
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

function ContactLinksList({ links }: { links: ContactLinks }) {
  const entries: Array<{
    key: string;
    label: string;
    href: string;
    icon: typeof LineIcon;
  }> = [];

  if (links.line) {
    entries.push({ key: "line", label: "ติดต่อทาง LINE", href: links.line, icon: LineIcon });
  }
  if (links.instagram) {
    entries.push({
      key: "instagram",
      label: "ติดต่อทาง Instagram",
      href: links.instagram,
      icon: InstagramIcon,
    });
  }
  if (links.facebook) {
    entries.push({
      key: "facebook",
      label: "ติดต่อทาง Facebook",
      href: links.facebook,
      icon: FacebookIcon,
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {entries.map((entry) => {
        const Icon = entry.icon;
        return (
          <a
            key={entry.key}
            href={entry.href}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-12 items-center justify-between gap-3 rounded-[12px] border border-border bg-surface px-4 text-[15px] leading-[22px] font-medium text-text hover:bg-surface-muted transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <Icon className="h-5 w-5 text-primary" />
              <span>{entry.label}</span>
            </span>
            <ExternalLink className="h-4 w-4 text-text-subtle" aria-hidden="true" />
          </a>
        );
      })}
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

  return (
    <section className="rounded-[16px] border border-border bg-surface p-5">
      <h2 className="text-[16px] leading-[24px] font-semibold text-text">
        {state.kind === "owner" ? "ประกาศของคุณ" : "ช่องทางติดต่อผู้ขาย"}
      </h2>

      {state.kind === "guest" ? (
        <div className="mt-3 flex flex-col gap-2.5">
          <Button
            variant="primary"
            size="lg"
            fullWidth
            disabled={isOffline}
            onClick={() => setLoginSheetOpen(true)}
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            <span>ดูช่องทางติดต่อ</span>
          </Button>
          <p className="text-center text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            {isOffline
              ? contactErrorCopy("OFFLINE")
              : "เข้าสู่ระบบเพื่อดู LINE, Instagram หรือ Facebook ของผู้ขาย"}
          </p>
        </div>
      ) : null}

      {state.kind === "loading" ? (
        <div className="mt-3 flex flex-col gap-2.5">
          <Button variant="primary" size="lg" fullWidth disabled loading>
            กำลังโหลด…
          </Button>
        </div>
      ) : null}

      {state.kind === "ready" ? (
        <div className="mt-3 flex flex-col gap-2.5">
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
          <p className="text-center text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            {isOffline
              ? contactErrorCopy("OFFLINE")
              : `เหลือสิทธิ์ดูช่องทางติดต่อวันนี้ ${state.remainingToday} ครั้ง`}
          </p>
        </div>
      ) : null}

      {state.kind === "revealed" ? (
        <div className="mt-3 flex flex-col gap-3">
          <ContactLinksList links={state.links} />
          <div className="flex items-start gap-2 rounded-[12px] bg-warning-soft/75 px-3.5 py-2.5 text-[12px] leading-[18px] text-warning md:text-[15px] md:leading-[22px]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>
              ซื้อขายกันเองนอกแพลตฟอร์ม แนะนำให้นัดรับของในพื้นที่ส่วนกลางของหอ และตรวจของก่อนโอนเงินทุกครั้ง
            </p>
          </div>
          <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            เหลือสิทธิ์ดูช่องทางติดต่อวันนี้ {state.remainingToday} ครั้ง
          </p>
        </div>
      ) : null}

      {state.kind === "owner" ? (
        <div className="mt-3 flex flex-col gap-3">
          <ContactLinksList links={state.links} />
          <p className="text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]">
            นี่คือประกาศของคุณเอง ผู้ซื้อที่เข้าสู่ระบบจะเห็นช่องทางเหล่านี้เมื่อกดดู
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
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <Link
              href={`/items/${itemId}/edit`}
              className={buttonClasses({
                variant: "secondary",
                size: "lg",
                className: isOffline ? "opacity-45 pointer-events-none" : "",
              })}
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              <span>แก้ไข</span>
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
              <Check className="h-4 w-4" aria-hidden="true" />
              <span>ขายแล้ว</span>
            </Button>
          </div>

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
        </div>
      ) : null}

      {state.kind === "error" ? (
        <div className="mt-3 flex flex-col gap-3">
          <div className="flex items-start gap-2 rounded-[12px] bg-danger-soft px-3.5 py-3 text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <p>{contactErrorCopy(state.code, state.retryAfterSec)}</p>
          </div>
          {state.code === "NOT_FOUND" ? (
            <Link href="/" className={buttonClasses({ variant: "secondary", size: "sm", fullWidth: true })}>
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
    </section>
  );
}
