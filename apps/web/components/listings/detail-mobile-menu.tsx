"use client";

import { Flag, MoreVertical, Share2 } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useOptionalItemViewer } from "./item-viewer-context";
import { useShareListing } from "./share-button";

export function DetailMobileMenu({
  item,
}: {
  item: { id: string; title: string; priceThb: number };
}) {
  const [open, setOpen] = useState(false);
  const menuId = useId();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const viewer = useOptionalItemViewer();
  const { handleShare, shareFallbackDialog } = useShareListing(item, () => setOpen(false));

  useEffect(() => {
    if (!open) return;
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    items[0]?.focus({ preventScroll: true });

    const onPointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function handleMenuKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [],
    );
    if (items.length === 0) return;
    const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      items[(currentIdx + 1) % items.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      items[(currentIdx - 1 + items.length) % items.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      items[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      items[items.length - 1]?.focus();
    } else if (e.key === "Tab") {
      setOpen(false);
    }
  }

  const showReport = viewer && !viewer.isOwner;

  return (
    <>
      <div ref={menuRef} className="relative">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-controls={open ? menuId : undefined}
          aria-haspopup="menu"
          aria-label="ตัวเลือกเพิ่มเติม"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full text-text hover:bg-surface-muted cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <MoreVertical className="h-5 w-5" aria-hidden="true" />
        </button>

        {open ? (
          <div
            ref={panelRef}
            id={menuId}
            role="menu"
            aria-label="ตัวเลือกประกาศ"
            onKeyDown={handleMenuKeyDown}
            className="absolute right-0 top-12 z-40 flex w-[232px] flex-col overflow-hidden rounded-[14px] border border-border bg-surface py-1.5 shadow-lg"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleShare()}
              className="flex h-12 w-full items-center gap-3 px-4 text-left text-[15px] leading-[24px] text-text hover:bg-surface-muted transition-colors cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
            >
              <Share2 className="h-5 w-5 shrink-0" aria-hidden="true" />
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
                  "flex h-12 w-full items-center gap-3 px-4 text-left text-[15px] leading-[24px] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary",
                  viewer.reported
                    ? "text-text-muted hover:bg-surface-muted"
                    : "bg-danger-soft text-danger hover:bg-danger-soft/80",
                ].join(" ")}
              >
                <Flag className="h-5 w-5 shrink-0" aria-hidden="true" />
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
