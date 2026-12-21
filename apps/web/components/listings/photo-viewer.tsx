"use client";

import type { ItemImageDetail } from "@chula-marketplace/shared";
import { ChevronLeft, ChevronRight, ImageIcon, X } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useOverlayLock } from "@/components/ui/dialog";
import cdnLoader from "@/lib/image-loader";

/** A horizontal move of at least this many px, and more sideways than up/down, changes photo. */
const SWIPE_MIN_PX = 50;

/**
 * Full-screen photo viewer for the listing page (Figma 2.13 mobile, 2.14 desktop).
 *
 * Shows the whole photo uncropped (`-full.webp` through the CDN loader, never Vercel's optimizer)
 * on a dark background. Arrows, ← →, swipes, and thumbnails change photo and wrap around; ×,
 * Escape or a click on the dark background closes it. Pinch-zoom is left to the browser.
 */
export function PhotoViewer({
  images,
  title,
  index,
  onIndexChange,
  onClose,
}: {
  images: readonly ItemImageDetail[];
  title: string;
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  useOverlayLock(true, true, onClose, panelRef);

  const count = images.length;
  const safeIndex = count > 0 ? Math.min(index, count - 1) : 0;
  const current = images[safeIndex] ?? images[0];
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const activePointers = useRef(new Set<number>());
  const swipeStart = useRef<{ pointerId: number; x: number; y: number } | null>(null);
  const swiped = useRef(false);

  const go = useCallback(
    (delta: number) => {
      if (count > 1) onIndexChange((safeIndex + delta + count) % count);
    },
    [count, safeIndex, onIndexChange],
  );

  useEffect(() => {
    if (count < 2) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        go(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        go(1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [count, go]);

  if (!current) return null;
  const showPhoto = current.baseUrl !== failedSrc;

  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-label={`รูปภาพ ${title}`}
      tabIndex={-1}
      className="fixed inset-0 z-[60] flex flex-col bg-text text-on-primary focus:outline-none"
    >
      {/* Top bar: counter (and the title on desktop), close */}
      <div className="flex min-h-[60px] items-center justify-between gap-3 px-4 pt-[env(safe-area-inset-top)] md:min-h-[88px] md:px-8">
        <p className="flex min-w-0 items-center gap-3 text-[13px] leading-[18px] font-medium md:text-[15px] md:leading-[22px]">
          {count > 1 ? (
            <span className="shrink-0" aria-live="polite">
              {safeIndex + 1} / {count}
            </span>
          ) : null}
          <span className="hidden truncate font-normal opacity-70 md:inline">{title}</span>
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด"
          className="inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-full bg-white/15 transition-colors hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:h-12 md:w-12"
        >
          <X className="h-6 w-6" aria-hidden="true" />
        </button>
      </div>

      {/* Stage: the photo; the dark area around it closes the viewer */}
      <div
        data-testid="photo-viewer-stage"
        className="relative flex min-h-0 flex-1 touch-pan-y touch-pinch-zoom items-center justify-center md:px-28"
        onPointerDown={(e) => {
          activePointers.current.add(e.pointerId);
          swiped.current = false;
          const zoomed = typeof window !== "undefined" && (window.visualViewport?.scale ?? 1) > 1.05;
          if (activePointers.current.size > 1 || zoomed) {
            swipeStart.current = null;
            return;
          }
          swipeStart.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          activePointers.current.delete(e.pointerId);
          const start = swipeStart.current;
          swipeStart.current = null;
          const zoomed = typeof window !== "undefined" && (window.visualViewport?.scale ?? 1) > 1.05;
          if (!start || start.pointerId !== e.pointerId || activePointers.current.size > 0 || zoomed) {
            return;
          }
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy)) {
            swiped.current = true;
            go(dx < 0 ? 1 : -1);
          }
        }}
        onPointerCancel={(e) => {
          activePointers.current.delete(e.pointerId);
          swipeStart.current = null;
        }}
        onClick={(e) => {
          if (swiped.current) {
            swiped.current = false;
            return;
          }
          if (e.target === e.currentTarget) onClose();
        }}
      >
        {showPhoto ? (
          <Image
            key={current.id}
            // One fixed URL (the stored -full.webp), not a srcset: every srcset width would map to
            // the same file and give the browser a wrong natural size. `unoptimized` still never
            // touches Vercel's image optimizer, like the loader.
            src={cdnLoader({ src: current.baseUrl, width: 1920 })}
            unoptimized
            alt={`${title} รูปที่ ${safeIndex + 1}`}
            width={current.width}
            height={current.height}
            draggable={false}
            data-testid="photo-viewer-photo"
            onClick={(e) => e.stopPropagation()}
            onError={() => setFailedSrc(current.baseUrl)}
            className="h-auto max-h-full w-auto max-w-full select-none object-contain"
          />
        ) : (
          <ImageIcon className="h-10 w-10 opacity-60" aria-label={`${title} รูปที่ ${safeIndex + 1}`} />
        )}

        {count > 1 ? (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="รูปก่อนหน้า"
              className="absolute left-10 top-1/2 hidden h-[52px] w-[52px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/15 transition-colors hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:inline-flex"
            >
              <ChevronLeft className="h-6 w-6" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="รูปถัดไป"
              className="absolute right-10 top-1/2 hidden h-[52px] w-[52px] -translate-y-1/2 cursor-pointer items-center justify-center rounded-full bg-white/15 transition-colors hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white md:inline-flex"
            >
              <ChevronRight className="h-6 w-6" aria-hidden="true" />
            </button>
          </>
        ) : null}
      </div>

      {/* Bottom: dots and a swipe hint on mobile, thumbnails on desktop */}
      <div className="flex min-h-[72px] flex-col items-center justify-center gap-2 pb-[max(16px,env(safe-area-inset-bottom))] md:min-h-[128px] md:pb-7">
        {count > 1 ? (
          <>
            <div className="flex gap-2 md:hidden" aria-hidden="true">
              {images.map((img, i) => (
                <span
                  key={img.id}
                  className={["h-2 w-2 rounded-full bg-white", i === safeIndex ? "" : "opacity-40"].join(" ")}
                />
              ))}
            </div>
            <div className="hidden gap-3 md:flex">
              {images.map((img, i) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => onIndexChange(i)}
                  aria-label={`ดูรูปที่ ${i + 1}`}
                  aria-current={i === safeIndex ? "true" : undefined}
                  className={[
                    "relative h-[72px] w-[96px] cursor-pointer overflow-hidden rounded-[10px] border-2 transition-opacity focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
                    i === safeIndex ? "border-white" : "border-transparent opacity-55 hover:opacity-90",
                  ].join(" ")}
                >
                  <Image
                    src={img.baseUrl}
                    alt=""
                    fill
                    sizes="96px"
                    draggable={false}
                    className="object-cover"
                  />
                </button>
              ))}
            </div>
          </>
        ) : null}
        <p className="text-[12px] leading-[18px] opacity-60 md:hidden">
          {count > 1 ? "ปัดเพื่อดูรูปอื่น · ถ่างนิ้วเพื่อซูม" : "ถ่างนิ้วเพื่อซูม"}
        </p>
      </div>
    </div>,
    document.body,
  );
}
