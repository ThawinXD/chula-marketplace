"use client";

import type { NotificationItem, NotificationKind } from "@chula-marketplace/shared";
import { AlertTriangle, Bell, Check, Clock, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { markNotificationsReadAction } from "@/app/me/notifications/actions";
import { Button } from "@/components/ui/button";
import { notificationCopy } from "@/lib/copy/notifications";
import { formatRelativeThaiTime } from "@/lib/format";
import { setUnreadNotifications } from "@/lib/header-profile";

const ICON_STYLE: Readonly<
  Record<NotificationKind, { className: string; Icon: typeof Clock }>
> = {
  LISTING_EXPIRED: { className: "bg-info-soft text-info", Icon: Clock },
  LISTING_HIDDEN: { className: "bg-warning-soft text-warning", Icon: AlertTriangle },
  LISTING_RESTORED: { className: "bg-success-soft text-success", Icon: Check },
  LISTING_REMOVED: { className: "bg-danger-soft text-danger", Icon: Trash2 },
};

export function NotificationList({
  notifications,
  nowIso,
  framed = true,
  onNavigate,
}: {
  notifications: NotificationItem[];
  nowIso: string;
  framed?: boolean;
  onNavigate?: () => void;
}) {
  const markedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const unreadIds = notifications
      .filter((n) => !n.read && !markedRef.current.has(n.id))
      .map((n) => n.id);
    if (unreadIds.length === 0) return;

    for (const id of unreadIds) markedRef.current.add(id);

    // On failure nothing is shown, but the IDs are sent again the next time the list is refreshed.
    const allowRetry = () => {
      for (const id of unreadIds) markedRef.current.delete(id);
    };

    void markNotificationsReadAction(unreadIds)
      .then((res) => {
        if (res.ok) {
          setUnreadNotifications(res.unread);
        } else {
          allowRetry();
        }
      })
      .catch(allowRetry);
  }, [notifications]);

  if (notifications.length === 0) {
    return (
      <div
        className={[
          "flex flex-col items-center gap-2.5 text-center",
          framed ? "pt-10 pb-6" : "px-5 py-8",
        ].join(" ")}
      >
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-primary-soft text-primary">
          <Bell className="h-[30px] w-[30px]" aria-hidden="true" />
        </div>
        <h2 className="text-[20px] leading-[30px] font-semibold text-text">
          ยังไม่มีการแจ้งเตือน
        </h2>
        <p className="text-[15px] leading-[24px] text-text-muted">
          เมื่อประกาศของคุณหมดอายุหรือถูกตรวจสอบ จะแสดงที่นี่
        </p>
      </div>
    );
  }

  const now = new Date(nowIso);

  return (
    <ul
      className={
        framed
          ? "divide-y divide-border overflow-hidden rounded-[16px] border border-border bg-surface"
          : "divide-y divide-border"
      }
    >
      {notifications.map((n) => {
        const copy = notificationCopy(n);
        const { className, Icon } = ICON_STYLE[n.kind];
        return (
          <li key={n.id}>
            <Link
              href={copy.href}
              onClick={onNavigate}
              className="flex items-start gap-3 bg-surface px-4 py-3.5 transition-colors hover:bg-surface-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary md:px-5 md:py-4"
            >
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${className}`}
                aria-hidden="true"
              >
                <Icon className="h-5 w-5" />
              </div>

              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <div className="flex items-start justify-between gap-2">
                  <p
                    className={[
                      "text-[15px] leading-[24px] text-text",
                      !n.read ? "font-medium" : "font-normal",
                    ].join(" ")}
                  >
                    {copy.title}
                  </p>
                  <div className="flex min-h-[24px] shrink-0 items-center gap-2">
                    <time
                      dateTime={n.createdAt}
                      className="whitespace-nowrap text-[12px] leading-[18px] text-text-muted md:text-[15px] md:leading-[22px]"
                    >
                      {formatRelativeThaiTime(n.createdAt, now)}
                    </time>
                    {!n.read ? (
                      <span className="inline-flex items-center">
                        <span className="h-2 w-2 rounded-full bg-primary" aria-hidden="true" />
                        <span className="sr-only">ยังไม่ได้อ่าน</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <p className="truncate text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
                  {n.itemTitle}
                </p>

                {copy.detail !== null ? (
                  <p className="text-[13px] leading-[20px] text-text-muted md:text-[15px] md:leading-[22px]">
                    {copy.detail}
                  </p>
                ) : null}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function NotificationListError({ onRetry }: { onRetry?: () => void } = {}) {
  const router = useRouter();

  return (
    <div
      className={[
        "flex flex-col items-center gap-2.5 text-center",
        onRetry ? "px-5 py-8" : "pt-10 pb-6",
      ].join(" ")}
    >
      <div className="flex h-16 w-16 items-center justify-center rounded-full bg-warning-soft text-warning">
        <AlertTriangle className="h-[30px] w-[30px]" aria-hidden="true" />
      </div>
      <h2 className="text-[20px] leading-[30px] font-semibold text-text">
        โหลดการแจ้งเตือนไม่ได้
      </h2>
      <p className="text-[15px] leading-[24px] text-text-muted">ลองใหม่อีกครั้ง</p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={() => (onRetry ? onRetry() : router.refresh())}
        className="mt-1"
      >
        ลองใหม่
      </Button>
    </div>
  );
}
