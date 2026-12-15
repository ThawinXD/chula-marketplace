"use client";

import { Flag, MoreHorizontal, Share2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useOptionalItemViewer } from "./item-viewer-context";
import { useShareListing } from "./share-button";

export function DetailMobileMenu({
  item,
}: {
  item: { id: string; title: string; priceThb: number };
}) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const viewer = useOptionalItemViewer();
  const { handleShare, shareFallbackDialog } = useShareListing(item, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const showReport = viewer && !viewer.isOwner;

  return (
    <>
      <div ref={menuRef} className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label="ตัวเลือกเพิ่มเติม"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer"
        >
          <MoreHorizontal className="h-5 w-5" />
        </button>

        {open ? (
          <div
            role="menu"
            aria-label="ตัวเลือกประกาศ"
            className="absolute right-0 top-11 z-40 flex w-52 flex-col gap-1 rounded-[14px] border border-border bg-surface p-1.5 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleShare()}
              className="flex h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[15px] leading-[22px] font-medium text-text hover:bg-surface-muted transition-colors cursor-pointer"
            >
              <Share2 className="h-4 w-4 text-text-muted" aria-hidden="true" />
              <span>แชร์ประกาศ</span>
            </button>

            {showReport ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  viewer.openReportFlow();
                }}
                className={[
                  "flex h-11 w-full items-center gap-2.5 rounded-[10px] px-3 text-left text-[15px] leading-[22px] font-medium transition-colors cursor-pointer",
                  viewer.reported
                    ? "text-text-muted hover:bg-surface-muted"
                    : "bg-danger-soft/55 text-danger hover:bg-danger-soft",
                ].join(" ")}
              >
                <Flag className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{viewer.reported ? "รายงานประกาศนี้แล้ว" : "รายงานประกาศ"}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {shareFallbackDialog}
    </>
  );
}
