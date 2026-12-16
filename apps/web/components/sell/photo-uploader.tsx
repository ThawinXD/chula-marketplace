"use client";

import { LIMITS } from "@chula-marketplace/shared";
import { AlertTriangle, Camera, ImageIcon, RefreshCw, ShieldCheck, Star, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  discardUploadAction,
  requestUploadSlotsAction,
} from "@/app/sell/actions";
import { ListingImage } from "@/components/ui/listing-image";
import { PHOTO_UPLOAD_COPY, SELL_FORM_COPY } from "@/lib/copy/errors";
import {
  PhotoTooLargeError,
  PhotoUnsupportedFormatError,
  prepareImageFile,
  uploadBlobToPresignedPost,
} from "@/lib/prepare-image";

export type PhotoTile =
  | {
      kind: "existing";
      localId: string;
      imageId: string;
      baseUrl: string;
    }
  | {
      kind: "upload";
      localId: string;
      previewUrl: string | null;
      status: "preparing" | "uploading" | "done" | "failed";
      progress: number;
      uploadId?: string;
      file?: File;
      preparedBlob?: Blob;
      contentType?: "image/webp" | "image/jpeg";
      errorMessage?: string;
    };

export interface PhotoUploaderProps {
  tiles: PhotoTile[];
  onChange: React.Dispatch<React.SetStateAction<PhotoTile[]>>;
  error?: string;
  disabled?: boolean;
  onSessionExpired?: () => void;
  /** "edit" marks newly added photos "รูปใหม่" and says replaced photos are deleted on save. */
  mode?: "create" | "edit";
}

/** Files a drop or the picker may add: images, plus HEIC/HEIF that some browsers leave untyped. */
function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);
}

export function PhotoUploader({
  tiles,
  onChange,
  error,
  disabled = false,
  onSessionExpired,
  mode = "create",
}: PhotoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const objectUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  async function processAndUploadTile(localId: string, file: File) {
    // Step 1: decode + resize + strip EXIF on canvas
    let prepared: { blob: Blob; contentType: "image/webp" | "image/jpeg" };
    try {
      prepared = await prepareImageFile(file);
    } catch (err) {
      const errorMessage =
        err instanceof PhotoTooLargeError
          ? PHOTO_UPLOAD_COPY.tooLargeAfterResize
          : err instanceof PhotoUnsupportedFormatError
            ? PHOTO_UPLOAD_COPY.unsupportedFormat
            : PHOTO_UPLOAD_COPY.unsupportedFormat;
      onChange((prev) =>
        prev.map((t) =>
          t.localId === localId && t.kind === "upload"
            ? { ...t, status: "failed", progress: 0, errorMessage }
            : t,
        ),
      );
      return;
    }

    const previewUrl = URL.createObjectURL(prepared.blob);
    objectUrlsRef.current.add(previewUrl);

    onChange((prev) =>
      prev.map((t) =>
        t.localId === localId && t.kind === "upload"
          ? {
              ...t,
              previewUrl,
              status: "uploading",
              progress: 5,
              preparedBlob: prepared.blob,
              contentType: prepared.contentType,
              errorMessage: undefined,
            }
          : t,
      ),
    );

    await uploadPreparedBlob(localId, prepared.blob, prepared.contentType);
  }

  async function uploadPreparedBlob(
    localId: string,
    blob: Blob,
    contentType: "image/webp" | "image/jpeg",
  ) {
    // Request a fresh presigned POST slot (slots expire after 10 minutes)
    const slotRes = await requestUploadSlotsAction({
      files: [{ contentType, size: blob.size }],
    });

    if (!slotRes.ok) {
      if (slotRes.code === "UNAUTHENTICATED") {
        onSessionExpired?.();
      }
      const errorMessage =
        slotRes.code === "UPLOAD_LIMIT_REACHED"
          ? PHOTO_UPLOAD_COPY.uploadLimitReached
          : slotRes.code === "RATE_LIMITED"
            ? PHOTO_UPLOAD_COPY.rateLimited
            : PHOTO_UPLOAD_COPY.networkFailed;
      onChange((prev) =>
        prev.map((t) =>
          t.localId === localId && t.kind === "upload"
            ? { ...t, status: "failed", progress: 0, errorMessage }
            : t,
        ),
      );
      return;
    }

    const slot = slotRes.slots[0];
    if (!slot) return;

    try {
      await uploadBlobToPresignedPost(slot, blob, contentType, (percent) => {
        onChange((prev) =>
          prev.map((t) =>
            t.localId === localId && t.kind === "upload"
              ? { ...t, progress: percent }
              : t,
          ),
        );
      });

      onChange((prev) =>
        prev.map((t) =>
          t.localId === localId && t.kind === "upload"
            ? {
                ...t,
                status: "done",
                progress: 100,
                uploadId: slot.uploadId,
                errorMessage: undefined,
              }
            : t,
        ),
      );
    } catch {
      onChange((prev) =>
        prev.map((t) =>
          t.localId === localId && t.kind === "upload"
            ? {
                ...t,
                status: "failed",
                progress: 0,
                errorMessage: PHOTO_UPLOAD_COPY.networkFailed,
              }
            : t,
        ),
      );
    }
  }

  function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    addFiles(selected);
  }

  function addFiles(selected: File[]) {
    if (disabled || selected.length === 0) return;

    const remaining = LIMITS.imagesPerListing.max - tiles.length;
    if (remaining <= 0) {
      setNotice(PHOTO_UPLOAD_COPY.tooManySelected);
      return;
    }

    if (selected.length > remaining) {
      setNotice(PHOTO_UPLOAD_COPY.tooManySelected);
    } else {
      setNotice(null);
    }

    const accepted = selected.slice(0, remaining);
    const created: Array<{ localId: string; file: File }> = accepted.map((file) => ({
      localId: crypto.randomUUID(),
      file,
    }));

    onChange((prev) => [
      ...prev,
      ...created.map(
        ({ localId, file }): PhotoTile => ({
          kind: "upload",
          localId,
          previewUrl: null,
          status: "preparing",
          progress: 0,
          file,
        }),
      ),
    ]);

    for (const item of created) {
      void processAndUploadTile(item.localId, item.file);
    }
  }

  function handleRetry(tile: PhotoTile) {
    if (disabled || tile.kind !== "upload") return;
    if (tile.preparedBlob && tile.contentType) {
      onChange((prev) =>
        prev.map((t) =>
          t.localId === tile.localId && t.kind === "upload"
            ? { ...t, status: "uploading", progress: 5, errorMessage: undefined }
            : t,
        ),
      );
      void uploadPreparedBlob(tile.localId, tile.preparedBlob, tile.contentType);
    } else if (tile.file) {
      onChange((prev) =>
        prev.map((t) =>
          t.localId === tile.localId && t.kind === "upload"
            ? { ...t, status: "preparing", progress: 0, errorMessage: undefined }
            : t,
        ),
      );
      void processAndUploadTile(tile.localId, tile.file);
    }
  }

  function handleRemove(tile: PhotoTile) {
    if (disabled) return;
    if (tile.kind === "upload") {
      if (tile.previewUrl) {
        URL.revokeObjectURL(tile.previewUrl);
        objectUrlsRef.current.delete(tile.previewUrl);
      }
      if (tile.uploadId) {
        void discardUploadAction(tile.uploadId);
      }
    }
    onChange((prev) => prev.filter((t) => t.localId !== tile.localId));
  }

  function handleMakeCover(localId: string) {
    if (disabled) return;
    onChange((prev) => {
      const idx = prev.findIndex((t) => t.localId === localId);
      if (idx <= 0) return prev;
      const copy = [...prev];
      const [chosen] = copy.splice(idx, 1);
      if (!chosen) return prev;
      return [chosen, ...copy];
    });
  }

  /** Moves the dragged photo to `targetId`'s position (desktop drag to reorder). */
  function handleReorderDrop(targetId: string) {
    const sourceId = draggingId;
    setDraggingId(null);
    if (disabled || !sourceId || sourceId === targetId) return;
    onChange((prev) => {
      const from = prev.findIndex((t) => t.localId === sourceId);
      const to = prev.findIndex((t) => t.localId === targetId);
      if (from < 0 || to < 0) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      if (!moved) return prev;
      copy.splice(to, 0, moved);
      return copy;
    });
  }

  function isFileDrag(e: React.DragEvent): boolean {
    return Array.from(e.dataTransfer.types).includes("Files");
  }

  const canAddMore = tiles.length < LIMITS.imagesPerListing.max && !disabled;
  const helperText =
    mode === "edit" ? SELL_FORM_COPY.photosEditHelper : SELL_FORM_COPY.photosPrivacy;

  return (
    <div
      className="flex flex-col gap-2 md:gap-4"
      onDragOver={(e) => {
        if (!isFileDrag(e) || !canAddMore) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!fileDragOver) setFileDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setFileDragOver(false);
      }}
      onDrop={(e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        setFileDragOver(false);
        addFiles(Array.from(e.dataTransfer.files).filter(isImageFile));
      }}
    >
      <div className="flex flex-col gap-0.5">
        <h2 className="text-[13px] leading-[18px] font-medium text-text md:text-[17px] md:leading-[26px] md:font-semibold">
          {SELL_FORM_COPY.photosLabel}
        </h2>
        <p className="hidden text-[15px] leading-[22px] text-text-muted md:block">
          {mode === "edit" ? SELL_FORM_COPY.photosEditSubtitle : SELL_FORM_COPY.photosCreateSubtitle}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-4 md:grid-cols-[repeat(3,160px)]">
        {tiles.map((tile, index) => {
          const isCover = index === 0;
          const isFailed = tile.kind === "upload" && tile.status === "failed";
          const isBusy =
            tile.kind === "upload" &&
            (tile.status === "preparing" || tile.status === "uploading");
          const isNew = mode === "edit" && tile.kind === "upload";
          const canDrag = !disabled && !isBusy && tiles.length > 1;

          return (
            <div key={tile.localId} className="flex flex-col gap-1">
              <div
                draggable={canDrag}
                onDragStart={(e) => {
                  if (!canDrag) return;
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", tile.localId);
                  setDraggingId(tile.localId);
                }}
                onDragEnd={() => setDraggingId(null)}
                onDragOver={(e) => {
                  if (!draggingId) return;
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={(e) => {
                  if (!draggingId) return;
                  e.preventDefault();
                  e.stopPropagation();
                  handleReorderDrop(tile.localId);
                }}
                data-testid="photo-tile"
                className={[
                  "relative aspect-square w-full overflow-hidden rounded-[12px] bg-surface-muted",
                  isFailed ? "border border-danger" : "",
                  canDrag ? "md:cursor-grab" : "",
                  draggingId === tile.localId ? "opacity-50" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {tile.kind === "existing" ? (
                  <ListingImage
                    baseUrl={tile.baseUrl}
                    alt={`รูปสินค้า ${index + 1}`}
                    sizes="180px"
                    className="h-full w-full"
                  />
                ) : tile.previewUrl ? (
                  <Image
                    src={tile.previewUrl}
                    alt={`รูปสินค้า ${index + 1}`}
                    fill
                    unoptimized
                    draggable={false}
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-text-subtle">
                    <ImageIcon className="h-7 w-7" aria-hidden="true" />
                  </div>
                )}

                {!isBusy && !isFailed ? (
                  isCover ? (
                    <span className="absolute bottom-1.5 left-1.5 inline-flex h-[22px] items-center rounded-[6px] bg-primary-soft px-2 text-[12px] leading-[16px] font-medium text-primary md:bottom-2 md:left-2 md:text-[15px] md:leading-[22px]">
                      รูปหลัก
                    </span>
                  ) : isNew ? (
                    <span className="absolute bottom-1.5 left-1.5 inline-flex h-[22px] items-center rounded-[6px] bg-success-soft px-2 text-[12px] leading-[16px] font-medium text-success md:bottom-2 md:left-2 md:bg-info-soft md:text-[15px] md:leading-[22px] md:text-info">
                      รูปใหม่
                    </span>
                  ) : null
                ) : null}

                {!isCover && !isBusy && !isFailed && !disabled ? (
                  <button
                    type="button"
                    onClick={() => handleMakeCover(tile.localId)}
                    title="ตั้งเป็นรูปหลัก"
                    aria-label={`ตั้งรูปที่ ${index + 1} เป็นรูปหลัก`}
                    className="absolute bottom-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-text hover:text-primary cursor-pointer md:bottom-2 md:right-2 md:h-7 md:w-7"
                  >
                    <Star className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}

                {!disabled ? (
                  <button
                    type="button"
                    onClick={() => handleRemove(tile)}
                    aria-label={`ลบรูปที่ ${index + 1}`}
                    className="absolute right-1.5 top-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-text hover:text-danger cursor-pointer md:right-2 md:top-2 md:h-7 md:w-7"
                  >
                    <X className="h-3.5 w-3.5 md:h-4 md:w-4" />
                  </button>
                ) : null}

                {isBusy && tile.kind === "upload" ? (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-text/55 px-2 text-on-primary">
                    <span className="text-[12px] font-medium md:text-[15px] md:leading-[22px]">
                      {tile.status === "preparing" ? "กำลังย่อรูป…" : `${tile.progress}%`}
                    </span>
                    <div className="h-1.5 w-4/5 overflow-hidden rounded-full bg-white/30">
                      <div
                        className="h-full bg-white transition-all"
                        style={{ width: `${Math.max(10, tile.progress)}%` }}
                      />
                    </div>
                  </div>
                ) : null}

                {isFailed && tile.kind === "upload" ? (
                  <button
                    type="button"
                    onClick={() => handleRetry(tile)}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-danger/85 p-2 text-center text-on-primary cursor-pointer"
                  >
                    <RefreshCw className="h-5 w-5" aria-hidden="true" />
                    <span className="text-[12px] font-semibold md:text-[15px] md:leading-[22px]">
                      ลองใหม่
                    </span>
                  </button>
                ) : null}
              </div>

              {isFailed && tile.kind === "upload" && tile.errorMessage ? (
                <p role="alert" className="text-[11px] leading-[15px] text-danger md:text-[15px] md:leading-[22px]">
                  {tile.errorMessage}
                </p>
              ) : null}
            </div>
          );
        })}

        {canAddMore ? (
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={[
              "flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed bg-surface text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer md:gap-1.5 md:bg-surface-muted",
              fileDragOver
                ? "border-primary text-primary"
                : error
                  ? "border-danger"
                  : "border-text-subtle md:border-border",
            ].join(" ")}
          >
            <Camera className="h-6 w-6" aria-hidden="true" />
            <span className="text-[12px] leading-[18px] md:text-[15px] md:leading-[22px] md:font-medium md:text-text">
              เพิ่มรูป
            </span>
            <span className="hidden text-[15px] leading-[22px] text-text-muted md:block">
              หรือลากมาวางที่นี่
            </span>
          </button>
        ) : null}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
        multiple
        onChange={handleFilesSelected}
        className="sr-only"
        aria-label="เลือกรูปสินค้า"
      />

      {notice ? (
        <p className="flex items-center gap-1.5 text-[12px] leading-[18px] text-warning md:text-[15px] md:leading-[22px]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{notice}</span>
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-[13px] leading-[20px] text-danger md:text-[15px] md:leading-[22px]">
          {error}
        </p>
      ) : (
        <>
          <p className="text-[12px] leading-[18px] text-text-muted md:hidden">{helperText}</p>
          <p className="hidden items-center gap-2 text-[15px] leading-[22px] text-text-muted md:flex">
            <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
            <span>{SELL_FORM_COPY.photosPrivacy}</span>
          </p>
        </>
      )}
    </div>
  );
}
