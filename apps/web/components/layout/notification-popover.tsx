"use client";

import Link from "next/link";
import { useEffect, useId, useState } from "react";
import type { HeaderNotifications } from "@/app/api/me/notifications/route";
import { NotificationList, NotificationListError } from "@/components/account/notification-list";
import { Skeleton } from "@/components/ui/skeleton";
import { clearHeaderProfile } from "@/lib/header-profile";

type PopoverState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "loaded"; data: HeaderNotifications };

function isHeaderNotifications(value: unknown): value is HeaderNotifications {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;
  return Array.isArray(candidate.notifications) && typeof candidate.nowIso === "string";
}

function PopoverSkeleton() {
  return (
    <div role="status" className="divide-y divide-border">
      <span className="sr-only">กำลังโหลดการแจ้งเตือน</span>
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-start gap-3 px-5 py-4">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2 pt-0.5">
            <Skeleton className="h-4 w-3/5 rounded-full" />
            <Skeleton className="h-4 w-4/5 rounded-full" />
            <Skeleton className="h-3.5 w-2/5 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function NotificationPopover({ id, onClose }: { id: string; onClose: () => void }) {
  const headingId = useId();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<PopoverState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function load() {
      try {
        const res = await fetch("/api/me/notifications", {
          cache: "no-store",
          signal,
        });
        if (signal.aborted) return;

        if (res.status === 401) {
          clearHeaderProfile();
          return;
        }
        if (!res.ok) {
          setState({ status: "error" });
          return;
        }

        const body = (await res.json().catch(() => null)) as unknown;
        if (signal.aborted) return;

        if (!isHeaderNotifications(body)) {
          setState({ status: "error" });
          return;
        }

        setState({ status: "loaded", data: body });
      } catch {
        if (!signal.aborted) {
          setState({ status: "error" });
        }
      }
    }

    void load();
    return () => {
      controller.abort();
    };
  }, [attempt]);

  function handleRetry() {
    setState({ status: "loading" });
    setAttempt((n) => n + 1);
  }

  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className="absolute right-0 top-12 z-40 hidden w-[384px] flex-col overflow-hidden rounded-[16px] border border-border bg-surface shadow-lg md:flex"
    >
      <div className="flex items-center justify-between border-b border-border px-5 py-3">
        <h2 id={headingId} className="text-[17px] leading-[26px] font-semibold text-text">
          การแจ้งเตือน
        </h2>
        <Link
          href="/me/notifications?tab=email"
          onClick={onClose}
          className="rounded-[6px] text-[15px] leading-[22px] text-text-muted transition-colors hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          ตั้งค่าอีเมล
        </Link>
      </div>

      <div className="max-h-[min(520px,calc(100dvh-200px))] overflow-y-auto overscroll-contain">
        {state.status === "loading" ? (
          <PopoverSkeleton />
        ) : state.status === "error" ? (
          <NotificationListError onRetry={handleRetry} />
        ) : (
          <NotificationList
            notifications={state.data.notifications}
            nowIso={state.data.nowIso}
            framed={false}
            onNavigate={onClose}
          />
        )}
      </div>

      <div className="border-t border-border">
        <Link
          href="/me/notifications"
          onClick={onClose}
          className="block py-3 text-center text-[15px] leading-[22px] font-medium text-primary transition-colors hover:bg-surface-muted/40 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
        >
          ดูทั้งหมด
        </Link>
      </div>
    </section>
  );
}
