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
      <aside aria-label="ประกาศจากทีม" className="mx-auto w-full max-w-[1292px] px-4 pt-3 md:px-6">
        <div className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft px-3 py-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <p className="flex-1 wrap-break-word">{maintenanceBanner}</p>
        </div>
      </aside>
    );
  }

  if (isOffline) {
    return (
      <aside aria-label="ประกาศจากทีม" className="mx-auto w-full max-w-[1292px] px-4 pt-3 md:px-6">
        <div className="flex items-start gap-2.5 rounded-[12px] bg-warning-soft px-3 py-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]">
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
          <p className="flex-1 wrap-break-word">{OFFLINE_BANNER_COPY}</p>
        </div>
      </aside>
    );
  }

  if (!announcement) return null;

  const isWarning = announcement.tone === "WARNING";
  const isInternalLink = Boolean(announcement.linkUrl?.startsWith("/"));

  return (
    <aside aria-label="ประกาศจากทีม" className="mx-auto w-full max-w-[1292px] px-4 pt-3 md:px-6">
      <div
        className={[
          "flex items-start gap-2.5 rounded-[12px] px-3 py-3 text-[13px] leading-[20px] text-text md:text-[15px] md:leading-[22px]",
          isWarning ? "bg-warning-soft" : "bg-info-soft",
        ].join(" ")}
      >
        {isWarning ? (
          <AlertTriangle className="h-5 w-5 shrink-0 text-warning" aria-hidden="true" />
        ) : (
          <Megaphone className="h-5 w-5 shrink-0 text-info" aria-hidden="true" />
        )}
        <p className="flex-1 wrap-break-word">
          {announcement.message}
          {announcement.linkUrl ? (
            <>
              {" "}
              {isInternalLink ? (
                <Link href={announcement.linkUrl} className="font-medium text-info underline underline-offset-2">
                  อ่านเพิ่มเติม
                </Link>
              ) : (
                <a
                  href={announcement.linkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-medium text-info underline underline-offset-2"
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
            className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full hover:bg-black/5 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </aside>
  );
}
