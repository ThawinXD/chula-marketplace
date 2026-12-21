"use client";

import type { ItemImageDetail } from "@chula-marketplace/shared";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useRef, useState, type TouchEvent } from "react";
import { ListingImage } from "@/components/ui/listing-image";
import { PhotoViewer } from "./photo-viewer";

export function PhotoGallery({
  images,
  title,
}: {
  images: readonly ItemImageDetail[];
  title: string;
}) {
  const [index, setIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const openButtonRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);

  // Back on the photo after the viewer closes, even where a click doesn't focus a button (Safari).
  useEffect(() => {
    if (wasOpen.current && !viewerOpen) openButtonRef.current?.focus({ preventScroll: true });
    wasOpen.current = viewerOpen;
  }, [viewerOpen]);
  const safeImages = images.length > 0 ? images : [];
  const safeIndex = safeImages.length > 0 ? Math.min(index, safeImages.length - 1) : 0;
  const current = safeImages[safeIndex] ?? safeImages[0] ?? null;

  function prev() {
    setIndex(() => (safeIndex - 1 + safeImages.length) % safeImages.length);
  }

  function next() {
    setIndex(() => (safeIndex + 1) % safeImages.length);
  }

  // Phones change photos by swiping (the arrows are desktop-only). Ignore multi-touch / zoomed pinch.
  function onTouchStart(e: TouchEvent) {
    const zoomed = typeof window !== "undefined" && (window.visualViewport?.scale ?? 1) > 1.05;
    if (e.touches.length > 1 || zoomed) {
      touchStart.current = null;
      return;
    }
    const t = e.touches[0];
    touchStart.current = t ? { x: t.clientX, y: t.clientY } : null;
  }

  function onTouchEnd(e: TouchEvent) {
    const start = touchStart.current;
    touchStart.current = null;
    const zoomed = typeof window !== "undefined" && (window.visualViewport?.scale ?? 1) > 1.05;
    const t = e.changedTouches[0];
    if (!start || !t || safeImages.length < 2 || e.touches.length > 0 || zoomed) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    if (dx < 0) next();
    else prev();
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        className="relative aspect-[6/5] w-full overflow-hidden bg-surface-muted md:aspect-[4/3] md:rounded-[16px] md:border md:border-border"
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        <ListingImage
          baseUrl={current?.baseUrl}
          alt={title}
          sizes="(max-width: 767px) 100vw, 760px"
          priority
          className="h-full w-full"
        />

        {/* Tap/click the photo for the full image view (Figma 2.13, 2.14) */}
        {current ? (
          <button
            ref={openButtonRef}
            type="button"
            onClick={() => setViewerOpen(true)}
            aria-label={
              safeImages.length > 1
                ? `ดูรูปเต็ม รูปที่ ${safeIndex + 1} จาก ${safeImages.length}`
                : "ดูรูปเต็ม"
            }
            className="absolute inset-0 cursor-zoom-in focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          />
        ) : null}

        {safeImages.length > 1 ? (
          <>
            <button
              type="button"
              onClick={prev}
              aria-label="รูปก่อนหน้า"
              className="absolute left-4 top-1/2 -translate-y-1/2 hidden md:inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface/95 text-text shadow-md hover:bg-surface cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="รูปถัดไป"
              className="absolute right-4 top-1/2 -translate-y-1/2 hidden md:inline-flex h-11 w-11 items-center justify-center rounded-full bg-surface/95 text-text shadow-md hover:bg-surface cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="absolute bottom-3 right-3 rounded-full bg-text/85 px-2.5 py-0.5 text-[12px] leading-[16px] font-medium text-on-primary md:bottom-4 md:right-4 md:rounded-[12px] md:px-3 md:py-1 md:text-[15px] md:leading-[20px]">
              <span className="md:hidden">
                {safeIndex + 1}/{safeImages.length}
              </span>
              <span className="hidden md:inline">
                {safeIndex + 1} / {safeImages.length}
              </span>
            </span>
          </>
        ) : null}
      </div>

      {safeImages.length > 1 ? (
        <div className="hidden gap-3 overflow-x-auto md:flex">
          {safeImages.map((img, i) => (
            <button
              key={img.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`ดูรูปที่ ${i + 1}`}
              aria-current={i === safeIndex ? "true" : undefined}
              className={[
                "relative h-[90px] w-[120px] shrink-0 overflow-hidden rounded-[10px] border-2 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
                i === safeIndex ? "border-primary" : "border-transparent opacity-75 hover:opacity-100",
              ].join(" ")}
            >
              <ListingImage
                baseUrl={img.baseUrl}
                alt={`${title} รูปที่ ${i + 1}`}
                sizes="120px"
                className="h-full w-full"
              />
            </button>
          ))}
        </div>
      ) : null}

      {viewerOpen && safeImages.length > 0 ? (
        <PhotoViewer
          images={safeImages}
          title={title}
          index={safeIndex}
          onIndexChange={setIndex}
          onClose={() => setViewerOpen(false)}
        />
      ) : null}
    </div>
  );
}
