"use client";

import { Image as ImageIcon, ShieldAlert, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent, type PointerEvent as ReactPointerEvent } from "react";
import { Button } from "@/components/ui/button";
import { computeCropLayout, computeSourceCropRect } from "@/lib/avatar-crop";
import { PHOTO_UPLOAD_COPY } from "@/lib/copy/errors";
import { prepareImageBitmap } from "@/lib/prepare-image";

const VIEWPORT_SIZE = 280;
const OUTPUT_AVATAR_PX = 512;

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
    return Promise.reject(new Error("Canvas unavailable"));
  }
  ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, outputSize, outputSize);
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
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
  const [loaded, setLoaded] = useState<LoadedBitmapState | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const [encoding, setEncoding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const dragOriginRef = useRef<{ pointerId: number; startX: number; startY: number; origX: number; origY: number } | null>(null);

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
          throw new Error("Canvas unavailable");
        }
        ctx.drawImage(bitmap, 0, 0, pw, ph);
        const blob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error("Preview failed"))),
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
      const previewUrl = URL.createObjectURL(prepared.blob);
      onConfirm({
        blob: prepared.blob,
        contentType: prepared.contentType,
        previewUrl,
      });
    } catch {
      setErrorMessage(PHOTO_UPLOAD_COPY.tooLargeAfterResize);
    } finally {
      setEncoding(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 md:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ปรับรูปโปรไฟล์"
    >
      <div className="flex h-full w-full flex-col justify-between bg-[#25272B] text-white md:h-auto md:max-w-[440px] md:rounded-[20px] md:border md:border-white/10 md:shadow-2xl">
        {/* Top bar */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 pt-[max(0.875rem,env(safe-area-inset-top))] pb-3.5 md:py-3.5">
          <button
            type="button"
            onClick={onCancel}
            className="text-[15px] font-medium text-white/80 hover:text-white cursor-pointer"
          >
            ยกเลิก
          </button>
          <h2 className="text-[17px] leading-[24px] font-semibold text-white">ปรับรูปโปรไฟล์</h2>
          <button
            type="button"
            onClick={onCancel}
            aria-label="ปิด"
            className="hidden h-8 w-8 items-center justify-center rounded-full text-white/70 hover:bg-white/10 md:inline-flex cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <span className="w-10 md:hidden" aria-hidden="true" />
        </div>

        {/* Interactive crop stage */}
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-5 py-5">
          {errorMessage ? (
            <div
              role="alert"
              className="w-full max-w-[320px] rounded-[12px] bg-danger/20 px-4 py-3 text-center text-[14px] text-white"
            >
              {errorMessage}
            </div>
          ) : null}

          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            style={{ width: VIEWPORT_SIZE, height: VIEWPORT_SIZE }}
            className={[
              "relative overflow-hidden rounded-[16px] bg-black/40 touch-none select-none",
              dragging ? "cursor-grabbing" : "cursor-grab",
            ].join(" ")}
          >
            {loaded && layout ? (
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

            {/* Circular reveal cutout overlay */}
            <div
              aria-hidden="true"
              style={{ boxShadow: "0 0 0 9999px rgba(0, 0, 0, 0.58)" }}
              className="pointer-events-none absolute inset-0 rounded-full border-2 border-white/95"
            />
          </div>

          <div className="flex w-full max-w-[300px] items-center gap-3">
            <ImageIcon className="h-4 w-4 shrink-0 text-white/60" aria-hidden="true" />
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
            <ImageIcon className="h-5 w-5 shrink-0 text-white/85" aria-hidden="true" />
          </div>

          <p className="text-[13px] leading-[18px] text-white/65">
            ลากเพื่อจัดตำแหน่ง ใช้แถบเพื่อซูม
          </p>

          <div className="flex w-full max-w-[340px] items-start gap-2.5 rounded-[12px] border border-white/10 bg-white/10 px-3.5 py-2.5 text-[12px] leading-[18px] text-white/85 md:text-[13px]">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-white/80" aria-hidden="true" />
            <p>
              ทุกคนเห็นรูปนี้ในหน้าประกาศ ห้ามใช้รูปที่มี QR code หรือช่องทางติดต่อ
            </p>
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center gap-3 border-t border-white/10 px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:py-4">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={handlePickFileChange}
            className="hidden"
          />
          <Button
            variant="secondary"
            size="lg"
            fullWidth
            disabled={encoding}
            onClick={() => fileInputRef.current?.click()}
            className="bg-white/15! text-white! border-white/15! hover:bg-white/25!"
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
    </div>
  );
}
