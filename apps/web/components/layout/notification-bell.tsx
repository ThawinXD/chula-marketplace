"use client";

import { Bell } from "lucide-react";
import Link from "next/link";
import { useHeaderProfile } from "@/lib/header-profile";

export function formatUnreadBadge(count: number): string {
  return count > 9 ? "9+" : String(count);
}

export function unreadAriaLabel(count: number): string {
  return count > 0 ? `การแจ้งเตือน ยังไม่ได้อ่าน ${count} รายการ` : "การแจ้งเตือน";
}

export function NotificationBell() {
  const { signedIn, unreadNotifications } = useHeaderProfile();

  if (!signedIn) {
    return null;
  }

  return (
    <Link
      href="/me/notifications"
      aria-label={unreadAriaLabel(unreadNotifications)}
      className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    >
      <Bell className="h-5 w-5" aria-hidden="true" />
      {unreadNotifications > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -top-px left-4 inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[12px] leading-[16px] font-medium text-on-primary ring-2 ring-surface md:h-[20px] md:min-w-[20px] md:px-1.5 md:text-[15px] md:leading-[20px]"
        >
          {formatUnreadBadge(unreadNotifications)}
        </span>
      ) : null}
    </Link>
  );
}
