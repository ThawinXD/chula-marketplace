"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useHeaderProfile } from "@/lib/header-profile";
import { NotificationPopover } from "./notification-popover";

export function formatUnreadBadge(count: number): string {
  return count > 9 ? "9+" : String(count);
}

export function unreadAriaLabel(count: number): string {
  return count > 0 ? `การแจ้งเตือน ยังไม่ได้อ่าน ${count} รายการ` : "การแจ้งเตือน";
}

function BellIconWithBadge({ unreadNotifications }: { unreadNotifications: number }) {
  return (
    <>
      <Bell className="h-5 w-5" aria-hidden="true" />
      {unreadNotifications > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -top-px left-4 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[12px] leading-[16px] font-medium text-on-primary ring-2 ring-surface md:h-[20px] md:min-w-[20px] md:px-1.5 md:text-[15px] md:leading-[20px]"
        >
          {formatUnreadBadge(unreadNotifications)}
        </span>
      ) : null}
    </>
  );
}

function NotificationBellControl({ unreadNotifications }: { unreadNotifications: number }) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const label = unreadAriaLabel(unreadNotifications);

  useLayoutEffect(() => {
    return () => setOpen(false);
  }, []);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus({ preventScroll: true });
      }
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleBlur(e: React.FocusEvent<HTMLDivElement>) {
    if (
      e.relatedTarget instanceof Node &&
      wrapperRef.current &&
      !wrapperRef.current.contains(e.relatedTarget)
    ) {
      setOpen(false);
    }
  }

  return (
    <>
      <Link
        href="/me/notifications"
        aria-label={label}
        className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:hidden"
      >
        <BellIconWithBadge unreadNotifications={unreadNotifications} />
      </Link>

      <div ref={wrapperRef} onBlur={handleBlur} className="relative hidden md:block">
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={open ? popoverId : undefined}
          aria-label={label}
          className={[
            "relative hidden h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:inline-flex",
            open ? "bg-surface-muted text-text" : "text-text-muted hover:bg-surface-muted hover:text-text",
          ].join(" ")}
        >
          <BellIconWithBadge unreadNotifications={unreadNotifications} />
        </button>

        {open ? <NotificationPopover id={popoverId} onClose={() => setOpen(false)} /> : null}
      </div>
    </>
  );
}

export function NotificationBell() {
  const { signedIn, unreadNotifications } = useHeaderProfile();

  if (!signedIn) {
    return null;
  }

  return <NotificationBellControl unreadNotifications={unreadNotifications} />;
}
