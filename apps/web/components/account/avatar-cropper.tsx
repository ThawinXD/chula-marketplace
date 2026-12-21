"use client";

import { AlertTriangle, Image as ImageIcon, X } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Button } from "@/components/ui/button";
import { useOverlayLock } from "@/components/ui/dialog";
import { computeCropLayout, computeSourceCropRect } from "@/lib/avatar-crop";
import { PHOTO_UPLOAD_COPY } from "@/lib/copy/errors";
import { prepareImageBitmap } from "@/lib/prepare-image";

const OUTPUT_AVATAR_PX = 512;
/** Diameter of the crop circle as a share of the square stage around it (mobile, desktop). */
const CIRCLE_RATIO_MOBILE = 330 / 390;
const CIRCLE_RATIO_DESKTOP = 360 / 472;
const DESKTOP_QUERY = "(min-width: 768px)";

function subscribeToDesktop(onChange: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(DESKTOP_QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

function getDesktopSnapshot(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(DESKTOP_QUERY).matches
    : false;
}

function useIsDesktop(): boolean {
  return useSyncExternalStore(subscribeToDesktop, getDesktopSnapshot, () => false);
}

/**
 * Width of the crop stage in CSS pixels, kept current as the window resizes. Takes the element
 * itself (from a callback ref), because the stage is a new element when the layout switches.
 */
function useElementWidth(el: HTMLDivElement | null): number {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    const update = () => setWidth(el.clientWidth);
    if (typeof ResizeObserver === "undefined") {
      const frame = requestAnimationFrame(update);
      return () => cancelAnimationFrame(frame);
    }
    // The observer also reports the starting size as soon as it observes.
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [el]);
  return width;
}

export interface AvatarCropperProps {
  file: File | null;
  onCancel: () => void;
  onPickAnother: (file: File) => void;
  onConfirm: (result: { blob: Blob; contentType: "image/webp" | "image/jpeg"; previewUrl: string }) => void;
}

interface LoadedBitmapState {
  bitmap: ImageBitmap;
  previewSrc: string;
  width: number;
  height: number;
}

function encodeCroppedCanvas(
  bitmap: ImageBitmap,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  outputSize: number,
  mimeType: "image/webp" | "image/jpeg",
  quality: number,
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = outputSize;
  canvas.height = outputSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    return Promise.reject(new Error("Canvas unavailable"));
  }
  if (mimeType === "image/jpeg") {
    // Flatten transparent PNGs onto white rather than black before JPEG encoding.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outputSize, outputSize);
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outputSize, outputSize);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (!blob) reject(new Error("Crop failed"));
        else resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

export function AvatarCropper({
  file,
  onCancel,
  onPickAnother,
  onConfirm,
}: AvatarCropperProps) {
  if (!file) return null;
  const fileKey = `${file.name}:${file.size}:${file.lastModified}`;
  return (
    <AvatarCropperModal
      key={fileKey}
      file={file}
      onCancel={onCancel}
      onPickAnother={onPickAnother}
      onConfirm={onConfirm}
    />
  );
}

function AvatarCropperModal({
  file,
  onCancel,
  onPickAnother,
  onConfirm,
}: Omit<AvatarCropperProps, "file"> & { file: File }) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const titleId = useId();
  const isDesktop = useIsDesktop();
  const stageWidth = useElementWidth(stageEl);
  // The crop is the circle, not the whole stage: the stage shows the photo around it, dimmed.
  const VIEWPORT_SIZE = Math.max(
    1,
    Math.round(stageWidth * (isDesktop ? CIRCLE_RATIO_DESKTOP : CIRCLE_RATIO_MOBILE)),
  );
  const [loaded, setLoaded] = useState<LoadedBitmapState | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [encoding, setEncoding] = useState(false);
  useOverlayLock(true, !encoding, onCancel, panelRef);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const dragOriginRef = useRef<{ pointerId: number; startX: number; startY: number; origX: number; origY: number } | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let previewUrl: string | null = null;
    let decodedBitmap: ImageBitmap | null = null;

    createImageBitmap(file, { imageOrientation: "from-image" })
      .then(async (bitmap) => {
        if (cancelled) {
          bitmap.close();
          return;
        }
        decodedBitmap = bitmap;
        // Downscale once into an EXIF-oriented preview URL for smooth 60fps panning.
        const maxPreview = 1024;
        const scale = Math.min(1, maxPreview / Math.max(bitmap.width, bitmap.height));
        const pw = Math.max(1, Math.round(bitmap.width * scale));
        const ph = Math.max(1, Math.round(bitmap.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = pw;
        canvas.height = ph;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          canvas.width = 0;
          canvas.height = 0;
          throw new Error("Canvas unavailable");
        }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, pw, ph);
        ctx.drawImage(bitmap, 0, 0, pw, ph);
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => {
              canvas.width = 0;
              canvas.height = 0;
              if (b) resolve(b);
              else reject(new Error("Preview failed"));
            },
            "image/jpeg",
            0.9,
          );
        });
        if (cancelled) {
          return;
        }
        previewUrl = URL.createObjectURL(blob);
        setLoaded({
          bitmap,
          previewSrc: previewUrl,
          width: bitmap.width,
          height: bitmap.height,
        });
      })
      .catch(() => {
        if (!cancelled) {
          setErrorMessage(PHOTO_UPLOAD_COPY.unsupportedFormat);
          setLoaded(null);
        }
      });

    return () => {
      cancelled = true;
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      if (decodedBitmap) decodedBitmap.close();
    };
  }, [file]);

  const layout = loaded
    ? computeCropLayout({
        imgWidth: loaded.width,
        imgHeight: loaded.height,
        viewportSize: VIEWPORT_SIZE,
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
      })
    : null;

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!loaded || !layout) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragOriginRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origX: layout.clampedOffsetX,
      origY: layout.clampedOffsetY,
    };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragOriginRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !loaded) return;
    const rawX = drag.origX + (e.clientX - drag.startX);
    const rawY = drag.origY + (e.clientY - drag.startY);
    const next = computeCropLayout({
      imgWidth: loaded.width,
      imgHeight: loaded.height,
      viewportSize: VIEWPORT_SIZE,
      zoom,
      offsetX: rawX,
      offsetY: rawY,
    });
    setOffset({ x: next.clampedOffsetX, y: next.clampedOffsetY });
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragOriginRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragOriginRef.current = null;
    setDragging(false);
  }

  function handleZoomChange(nextZoom: number) {
    setZoom(nextZoom);
    if (!loaded) return;
    const next = computeCropLayout({
      imgWidth: loaded.width,
      imgHeight: loaded.height,
      viewportSize: VIEWPORT_SIZE,
      zoom: nextZoom,
      offsetX: offset.x,
      offsetY: offset.y,
    });
    setOffset({ x: next.clampedOffsetX, y: next.clampedOffsetY });
  }

  function handlePickFileChange(e: ChangeEvent<HTMLInputElement>) {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (picked) {
      onPickAnother(picked);
    }
  }

  async function handleConfirm() {
    if (!loaded || encoding) return;
    setEncoding(true);
    setErrorMessage(null);
    try {
      const rect = computeSourceCropRect({
        imgWidth: loaded.width,
        imgHeight: loaded.height,
        viewportSize: VIEWPORT_SIZE,
        zoom,
        offsetX: offset.x,
        offsetY: offset.y,
      });

      const prepared = await prepareImageBitmap(
        { width: OUTPUT_AVATAR_PX, height: OUTPUT_AVATAR_PX },
        (_src, maxSide, mimeType, quality) =>
          encodeCroppedCanvas(
            loaded.bitmap,
            rect.sx,
            rect.sy,
            rect.sw,
            rect.sh,
            Math.min(OUTPUT_AVATAR_PX, maxSide),
            mimeType,
            quality,
          ),
      );
      if (!mountedRef.current) return;
      const previewUrl = URL.createObjectURL(prepared.blob);
      onConfirm({
        blob: prepared.blob,
        contentType: prepared.contentType,
        previewUrl,
      });
    } catch {
      if (mountedRef.current) {
        setErrorMessage(PHOTO_UPLOAD_COPY.tooLargeAfterResize);
      }
    } finally {
      if (mountedRef.current) {
        setEncoding(false);
      }
    }
  }

  const fileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="image/jpeg,image/png,image/webp"
      onChange={handlePickFileChange}
      className="hidden"
    />
  );

  const stage = (
    <div
      ref={setStageEl}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      data-testid="crop-stage"
      className={[
        "relative aspect-square w-full touch-none overflow-hidden select-none bg-info-soft",
        isDesktop ? "rounded-[12px]" : "mx-auto max-w-[60dvh]",
        dragging ? "cursor-grabbing" : "cursor-grab",
      ].join(" ")}
    >
      {loaded && layout && stageWidth > 0 ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={loaded.previewSrc}
          alt="ตัวอย่างรูปโปรไฟล์ที่กำลังปรับ"
          draggable={false}
          style={{
            width: layout.drawnWidth,
            height: layout.drawnHeight,
            left: "50%",
            top: "50%",
            transform: `translate(calc(-50% + ${layout.clampedOffsetX}px), calc(-50% + ${layout.clampedOffsetY}px))`,
          }}
          className="pointer-events-none absolute max-w-none select-none"
        />
      ) : null}

      {/* Circle guide; its shadow dims everything outside the crop */}
      <div
        aria-hidden="true"
        style={{
          width: VIEWPORT_SIZE,
          height: VIEWPORT_SIZE,
          boxShadow: "0 0 0 9999px rgba(30, 26, 29, 0.6)",
        }}
        className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white"
      />
    </div>
  );

  const zoomRow = (
    <div className="flex w-full items-center gap-3">
      <ImageIcon
        className={["h-4 w-4 shrink-0", isDesktop ? "text-text-muted" : "text-white"].join(" ")}
        aria-hidden="true"
      />
      <input
        type="range"
        min={1}
        max={3}
        step={0.02}
        value={zoom}
        disabled={!loaded || encoding}
        onChange={(e) => handleZoomChange(Number(e.target.value))}
        aria-label="ซูมรูปโปรไฟล์"
        className="h-1.5 flex-1 cursor-pointer accent-primary"
      />
      <ImageIcon
        className={["h-6 w-6 shrink-0", isDesktop ? "text-text-muted" : "text-white"].join(" ")}
        aria-hidden="true"
      />
    </div>
  );

  const ruleText = "ทุกคนเห็นรูปนี้ในหน้าประกาศ ห้ามใช้รูปที่มี QR code หรือช่องทางติดต่อ";

  if (isDesktop) {
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-scrim p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => {
          if (e.target === e.currentTarget && !encoding) onCancel();
        }}
      >
        <div
          ref={panelRef}
          tabIndex={-1}
          className="flex max-h-[95dvh] w-full max-w-[520px] flex-col gap-4 overflow-y-auto rounded-[20px] bg-surface p-6 shadow-2xl focus:outline-none"
        >
          <div className="flex items-center justify-between gap-3">
            <h2 id={titleId} className="text-[17px] leading-[26px] font-semibold text-text">
              ปรับรูปโปรไฟล์
            </h2>
            <button
              type="button"
              disabled={encoding}
              onClick={onCancel}
              aria-label="ปิด"
              className="inline-flex h-8 w-8 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <X className="h-[22px] w-[22px]" aria-hidden="true" />
            </button>
          </div>

          {errorMessage ? (
            <div
              role="alert"
              className="rounded-[12px] bg-danger-soft px-4 py-3 text-[15px] leading-[22px] text-danger"
            >
              {errorMessage}
            </div>
          ) : null}

          {stage}

          <div className="px-[54px]">{zoomRow}</div>

          <div className="flex items-start gap-2 rounded-[10px] bg-warning-soft px-3 py-2.5 text-[15px] leading-[22px] text-text">
            <AlertTriangle className="mt-[3px] h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
            <p>{ruleText}</p>
          </div>

          <div className="flex items-center justify-between gap-2.5">
            {fileInput}
            <Button
              variant="ghost"
              size="lg"
              disabled={encoding}
              onClick={() => fileInputRef.current?.click()}
            >
              เลือกรูปอื่น
            </Button>
            <div className="flex items-center gap-2.5">
              <Button variant="secondary" size="lg" disabled={encoding} onClick={onCancel}>
                ยกเลิก
              </Button>
              <Button
                variant="primary"
                size="lg"
                loading={encoding}
                disabled={!loaded}
                onClick={() => void handleConfirm()}
              >
                ใช้รูปนี้
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={panelRef}
      tabIndex={-1}
      className="fixed inset-0 z-50 flex flex-col bg-text text-white focus:outline-none"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      {/* Top bar */}
      <div className="grid grid-cols-[1fr_auto_1fr] items-center px-4 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3">
        <button
          type="button"
          disabled={encoding}
          onClick={onCancel}
          className="justify-self-start text-[15px] leading-[24px] text-white disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          ยกเลิก
        </button>
        <h2 id={titleId} className="text-[15px] leading-[24px] font-medium text-white">
          ปรับรูปโปรไฟล์
        </h2>
        <span aria-hidden="true" />
      </div>

      {/* Crop stage and controls */}
      <div className="flex min-h-0 flex-1 flex-col justify-center gap-5 overflow-y-auto pt-3">
        {errorMessage ? (
          <div
            role="alert"
            className="mx-4 rounded-[12px] bg-danger/25 px-4 py-3 text-center text-[14px] leading-[20px] text-white"
          >
            {errorMessage}
          </div>
        ) : null}

        {stage}

        <div className="mx-auto w-full max-w-[336px] px-4">{zoomRow}</div>

        <p className="text-center text-[13px] leading-[20px] text-white">
          ลากเพื่อจัดตำแหน่ง ใช้แถบเพื่อซูม
        </p>

        <div className="mx-4 flex items-start gap-2 rounded-[10px] bg-white/10 px-3 py-2.5 text-[12px] leading-[18px] text-white">
          <AlertTriangle className="mt-px h-4 w-4 shrink-0 text-warning-soft" aria-hidden="true" />
          <p>{ruleText}</p>
        </div>
      </div>

      {/* Footer actions */}
      <div className="flex items-center gap-3 px-4 pt-4 pb-[max(2rem,env(safe-area-inset-bottom))]">
        {fileInput}
        <Button
          variant="secondary"
          size="lg"
          fullWidth
          disabled={encoding}
          onClick={() => fileInputRef.current?.click()}
        >
          เลือกรูปอื่น
        </Button>
        <Button
          variant="primary"
          size="lg"
          fullWidth
          loading={encoding}
          disabled={!loaded}
          onClick={() => void handleConfirm()}
        >
          ใช้รูปนี้
        </Button>
      </div>
    </div>
  );
}
