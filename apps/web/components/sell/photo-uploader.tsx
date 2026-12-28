"use client";

import type { UploadSlot } from "@chula-marketplace/shared";
import { AlertTriangle, Camera, ImageIcon, RefreshCw, ShieldCheck, Star, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import {
  discardUploadAction,
  requestUploadSlotsAction,
} from "@/app/sell/actions";
import { ListingImage } from "@/components/ui/listing-image";
import { PHOTO_UPLOAD_COPY, SELL_FORM_COPY } from "@/lib/copy/errors";
import { clearHeaderProfile } from "@/lib/header-profile";
import { ignoreActionRejection, runSafeAction } from "@/lib/safe-action";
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
  /** Photos per listing, from the server's settings (GET /meta `limits.imagesPerListing`). */
  minPhotos: number;
  maxPhotos: number;
  /** GET /meta `limits.maxUnpublishedUploads`, named in the "too many uploads" message. */
  maxUnpublishedUploads: number;
  onChange: React.Dispatch<React.SetStateAction<PhotoTile[]>>;
  error?: string;
  disabled?: boolean;
  onSessionExpired?: () => void;
  onPolicyAckRequired?: () => void;
  /** "edit" marks newly added photos "รูปใหม่" and says replaced photos are deleted on save. */
  mode?: "create" | "edit";
}

/** Files a drop or the picker may add: images, plus HEIC/HEIF that some browsers leave untyped. */
function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(heic|heif)$/i.test(file.name);
}

export function PhotoUploader({
  tiles,
  minPhotos,
  maxPhotos,
  maxUnpublishedUploads,
  onChange,
  error,
  disabled = false,
  onSessionExpired,
  onPolicyAckRequired,
  mode = "create",
}: PhotoUploaderProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [fileDragOver, setFileDragOver] = useState(false);
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const controllersRef = useRef<Map<string, AbortController>>(new Map());
  const unmountedRef = useRef(false);

  useEffect(() => {
    unmountedRef.current = false;
    const urls = objectUrlsRef.current;
    const controllers = controllersRef.current;
    return () => {
      unmountedRef.current = true;
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
      for (const url of urls) {
        URL.revokeObjectURL(url);
      }
      urls.clear();
    };
  }, []);

  interface PreparedBatchItem {
    localId: string;
    blob: Blob;
    contentType: "image/webp" | "image/jpeg";
    controller: AbortController;
  }

  async function prepareSingleTile(
    localId: string,
    file: File,
    controller: AbortController,
  ): Promise<PreparedBatchItem | null> {
    if (controller.signal.aborted || unmountedRef.current) {
      return null;
    }

    let prepared: { blob: Blob; contentType: "image/webp" | "image/jpeg" };
    try {
      prepared = await prepareImageFile(file);
    } catch (err) {
      if (controllersRef.current.get(localId) === controller) {
        controllersRef.current.delete(localId);
      }
      if (controller.signal.aborted || unmountedRef.current) {
        return null;
      }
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
      return null;
    }

    if (controller.signal.aborted || unmountedRef.current) {
      return null;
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

    return {
      localId,
      blob: prepared.blob,
      contentType: prepared.contentType,
      controller,
    };
  }

  async function uploadToPresignedSlot(
    item: PreparedBatchItem,
    slot: UploadSlot,
  ) {
    const { localId, blob, contentType, controller } = item;

    if (controller.signal.aborted || unmountedRef.current) {
      ignoreActionRejection(discardUploadAction(slot.uploadId));
      if (controllersRef.current.get(localId) === controller) {
        controllersRef.current.delete(localId);
      }
      return;
    }

    try {
      await uploadBlobToPresignedPost(
        slot,
        blob,
        contentType,
        (percent) => {
          if (controller.signal.aborted || unmountedRef.current) return;
          onChange((prev) =>
            prev.map((t) =>
              t.localId === localId && t.kind === "upload"
                ? { ...t, progress: percent }
                : t,
            ),
          );
        },
        controller.signal,
      );

      if (controller.signal.aborted || unmountedRef.current) {
        ignoreActionRejection(discardUploadAction(slot.uploadId));
        return;
      }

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
      ignoreActionRejection(discardUploadAction(slot.uploadId));
      if (controller.signal.aborted || unmountedRef.current) {
        return;
      }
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
    } finally {
      if (controllersRef.current.get(localId) === controller) {
        controllersRef.current.delete(localId);
      }
    }
  }

  async function requestSlotsAndUploadBatch(items: PreparedBatchItem[]) {
    const activeItems = items.filter(
      (item) => !item.controller.signal.aborted && !unmountedRef.current,
    );
    if (activeItems.length === 0) return;

    const slotRes = await runSafeAction(() =>
      requestUploadSlotsAction({
        files: activeItems.map((item) => ({
          contentType: item.contentType,
          size: item.blob.size,
        })),
      }),
    );

    if (!slotRes.ok) {
      if (!unmountedRef.current) {
        if (slotRes.code === "UNAUTHENTICATED") {
          clearHeaderProfile();
          onSessionExpired?.();
        } else if (slotRes.code === "POLICY_ACK_REQUIRED") {
          onPolicyAckRequired?.();
        }
      }

      const errorMessage =
        slotRes.code === "UPLOAD_LIMIT_REACHED"
          ? PHOTO_UPLOAD_COPY.uploadLimitReached(maxUnpublishedUploads)
          : slotRes.code === "RATE_LIMITED"
            ? PHOTO_UPLOAD_COPY.rateLimited
            : PHOTO_UPLOAD_COPY.networkFailed;

      for (const item of activeItems) {
        if (controllersRef.current.get(item.localId) === item.controller) {
          controllersRef.current.delete(item.localId);
        }
      }

      if (unmountedRef.current) return;

      const failedIds = new Set(
        activeItems
          .filter((item) => !item.controller.signal.aborted)
          .map((item) => item.localId),
      );
      if (failedIds.size > 0) {
        onChange((prev) =>
          prev.map((t) =>
            failedIds.has(t.localId) && t.kind === "upload"
              ? { ...t, status: "failed", progress: 0, errorMessage }
              : t,
          ),
        );
      }
      return;
    }

    const uploadsToRun: Array<Promise<void>> = [];
    const missingSlotIds = new Set<string>();

    for (let index = 0; index < activeItems.length; index++) {
      const item = activeItems[index]!;
      const slot = slotRes.slots[index];

      if (item.controller.signal.aborted || unmountedRef.current) {
        if (slot?.uploadId) {
          ignoreActionRejection(discardUploadAction(slot.uploadId));
        }
        if (controllersRef.current.get(item.localId) === item.controller) {
          controllersRef.current.delete(item.localId);
        }
        continue;
      }

      if (!slot) {
        missingSlotIds.add(item.localId);
        if (controllersRef.current.get(item.localId) === item.controller) {
          controllersRef.current.delete(item.localId);
        }
        continue;
      }

      uploadsToRun.push(uploadToPresignedSlot(item, slot));
    }

    if (missingSlotIds.size > 0 && !unmountedRef.current) {
      onChange((prev) =>
        prev.map((t) =>
          missingSlotIds.has(t.localId) && t.kind === "upload"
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

    await Promise.all(uploadsToRun);
  }

  async function processAndUploadBatch(
    items: Array<{ localId: string; file: File; controller: AbortController }>,
  ) {
    const preparedResults = await Promise.all(
      items.map((item) => prepareSingleTile(item.localId, item.file, item.controller)),
    );
    const readyItems = preparedResults.filter(
      (item): item is PreparedBatchItem => item !== null,
    );
    if (readyItems.length > 0) {
      await requestSlotsAndUploadBatch(readyItems);
    }
  }

  function handleFilesSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    addFiles(selected);
  }

  function addFiles(selected: File[]) {
    if (disabled || selected.length === 0) return;

    const remaining = maxPhotos - tiles.length;
    if (remaining <= 0) {
      setNotice(PHOTO_UPLOAD_COPY.tooManySelected(maxPhotos));
      return;
    }

    if (selected.length > remaining) {
      setNotice(PHOTO_UPLOAD_COPY.tooManySelected(maxPhotos));
    } else {
      setNotice(null);
    }

    const accepted = selected.slice(0, remaining);
    const created = accepted.map((file) => {
      const localId = crypto.randomUUID();
      const controller = new AbortController();
      controllersRef.current.set(localId, controller);
      return { localId, file, controller };
    });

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

    void processAndUploadBatch(created);
  }

  function handleRetry(tile: PhotoTile) {
    if (disabled || tile.kind !== "upload") return;
    controllersRef.current.get(tile.localId)?.abort();

    if (tile.preparedBlob && tile.contentType) {
      const controller = new AbortController();
      controllersRef.current.set(tile.localId, controller);
      onChange((prev) =>
        prev.map((t) =>
          t.localId === tile.localId && t.kind === "upload"
            ? { ...t, status: "uploading", progress: 5, errorMessage: undefined }
            : t,
        ),
      );
      void requestSlotsAndUploadBatch([
        {
          localId: tile.localId,
          blob: tile.preparedBlob,
          contentType: tile.contentType,
          controller,
        },
      ]);
    } else if (tile.file) {
      const controller = new AbortController();
      controllersRef.current.set(tile.localId, controller);
      onChange((prev) =>
        prev.map((t) =>
          t.localId === tile.localId && t.kind === "upload"
            ? { ...t, status: "preparing", progress: 0, errorMessage: undefined }
            : t,
        ),
      );
      void processAndUploadBatch([{ localId: tile.localId, file: tile.file, controller }]);
    } else {
      controllersRef.current.delete(tile.localId);
      onChange((prev) => prev.filter((t) => t.localId !== tile.localId));
      fileInputRef.current?.click();
    }
  }

  function handleRemove(tile: PhotoTile) {
    if (disabled) return;
    if (tile.kind === "upload") {
      const controller = controllersRef.current.get(tile.localId);
      if (controller) {
        controller.abort();
        controllersRef.current.delete(tile.localId);
      }
      if (tile.previewUrl) {
        URL.revokeObjectURL(tile.previewUrl);
        objectUrlsRef.current.delete(tile.previewUrl);
      }
      if (tile.uploadId) {
        ignoreActionRejection(discardUploadAction(tile.uploadId));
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

  const canAddMore = tiles.length < maxPhotos && !disabled;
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
          {SELL_FORM_COPY.photosLabel(minPhotos, maxPhotos)}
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
                    className="absolute bottom-1.5 right-1.5 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-text hover:text-primary cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:bottom-2 md:right-2 md:h-7 md:w-7"
                  >
                    <Star className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}

                {!disabled ? (
                  <button
                    type="button"
                    onClick={() => handleRemove(tile)}
                    aria-label={`ลบรูปที่ ${index + 1}`}
                    className="absolute right-1.5 top-1.5 z-10 inline-flex h-6 w-6 items-center justify-center rounded-full border border-border bg-surface text-text hover:text-danger cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:right-2 md:top-2 md:h-7 md:w-7"
                  >
                    <X className="h-3.5 w-3.5 md:h-4 md:w-4" aria-hidden="true" />
                  </button>
                ) : null}

                {isBusy && tile.kind === "upload" ? (
                  <div
                    role="progressbar"
                    aria-label={`กำลังอัปโหลดรูปที่ ${index + 1}`}
                    aria-valuenow={tile.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-1.5 bg-text/55 px-2 text-on-primary"
                  >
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
                    aria-describedby={tile.errorMessage ? `photo-err-${tile.localId}` : undefined}
                    className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-danger/85 p-2 text-center text-on-primary cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-white"
                  >
                    <RefreshCw className="h-5 w-5" aria-hidden="true" />
                    <span className="text-[12px] font-semibold md:text-[15px] md:leading-[22px]">
                      ลองใหม่
                    </span>
                  </button>
                ) : null}
              </div>

              {isFailed && tile.kind === "upload" && tile.errorMessage ? (
                <p
                  id={`photo-err-${tile.localId}`}
                  role="alert"
                  className="text-[11px] leading-[15px] text-danger md:text-[15px] md:leading-[22px]"
                >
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
              "flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-[12px] border border-dashed bg-surface text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:gap-1.5 md:bg-surface-muted",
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
