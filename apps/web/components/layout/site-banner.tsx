"use client";

import { AlertTriangle, Megaphone, X } from "lucide-react";
import Link from "next/link";
import { OFFLINE_BANNER_COPY } from "@/lib/copy/errors";
import { useSiteStatus } from "./status-provider";

/**
 * Single under-header banner slot prioritized as:
 * 1. MAINTENANCE_BANNER env override
 * 2. Home-server offline notice
 * 3. Live site announcement from /api/status (never baked into cached HTML)
 */
export function SiteBanner() {
  const { maintenanceBanner, isOffline, announcement, dismissAnnouncement } = useSiteStatus();

  if (maintenanceBanner) {
    return (
      <aside aria-label="ประกาศจากทีม" className="mx-auto w-full max-w-[1244px] px-4 pt-3 md:px-6">
        <div className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft px-4 py-3 text-[14px] leading-[22px] text-warning md:text-[15px] md:leading-[22px]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="flex-1 wrap-break-word font-medium">{maintenanceBanner}</p>
        </div>
      </aside>
    );
  }

  if (isOffline) {
    return (
      <aside aria-label="ประกาศจากทีม" className="mx-auto w-full max-w-[1244px] px-4 pt-3 md:px-6">
        <div className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft px-4 py-3 text-[14px] leading-[22px] text-warning md:text-[15px] md:leading-[22px]">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <p className="flex-1 wrap-break-word font-medium">{OFFLINE_BANNER_COPY}</p>
        </div>
      </aside>
    );
  }

  if (!announcement) return null;

  const isWarning = announcement.tone === "WARNING";
  const isInternalLink = Boolean(announcement.linkUrl?.startsWith("/"));

  return (
    <aside aria-label="ประกาศจากทีม" className="mx-auto w-full max-w-[1244px] px-4 pt-3 md:px-6">
      <div
        className={[
          "flex items-start gap-2.5 rounded-[12px] px-4 py-3 text-[14px] leading-[22px] md:text-[15px] md:leading-[22px]",
          isWarning ? "bg-warning-soft text-warning" : "bg-info-soft text-info",
        ].join(" ")}
      >
        {isWarning ? (
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        ) : (
          <Megaphone className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        )}
        <p className="flex-1 wrap-break-word font-medium">
          {announcement.message}
          {announcement.linkUrl ? (
            <>
              {" "}
              {isInternalLink ? (
                <Link href={announcement.linkUrl} className="underline underline-offset-2 font-semibold">
                  อ่านเพิ่มเติม
                </Link>
              ) : (
                <a
                  href={announcement.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline underline-offset-2 font-semibold"
                >
                  อ่านเพิ่มเติม
                </a>
              )}
            </>
          ) : null}
        </p>
        {announcement.dismissible ? (
          <button
            type="button"
            aria-label="ปิดประกาศ"
            onClick={() => dismissAnnouncement(announcement.id)}
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-black/5 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        ) : null}
      </div>
    </aside>
  );
}
