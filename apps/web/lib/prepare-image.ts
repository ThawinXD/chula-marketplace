import { LIMITS, type UploadSlot } from "@chula-marketplace/shared";

export const IMAGE_PREP_LADDER = [
  { maxSide: 2048, quality: 0.85 },
  { maxSide: 1600, quality: 0.85 },
  { maxSide: 1600, quality: 0.7 },
] as const;

export class PhotoUnsupportedFormatError extends Error {
  constructor() {
    super("Unsupported photo format");
    this.name = "PhotoUnsupportedFormatError";
  }
}

export class PhotoTooLargeError extends Error {
  constructor() {
    super("Photo exceeds 3 MB after resizing");
    this.name = "PhotoTooLargeError";
  }
}

export type ImageEncoderFn = (
  source: { width: number; height: number },
  maxSide: number,
  mimeType: "image/webp" | "image/jpeg",
  quality: number,
) => Promise<Blob>;

function computeTargetDimensions(
  width: number,
  height: number,
  maxSide: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) {
    return { width, height };
  }
  const scale = maxSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

async function encodeBitmapOnCanvas(
  source: ImageBitmap,
  maxSide: number,
  mimeType: "image/webp" | "image/jpeg",
  quality: number,
): Promise<Blob> {
  const { width, height } = computeTargetDimensions(source.width, source.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    canvas.width = 0;
    canvas.height = 0;
    throw new PhotoUnsupportedFormatError();
  }
  if (mimeType === "image/jpeg") {
    // Flatten transparent regions onto white instead of black before JPEG encoding.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
  }
  // Redrawing onto canvas strips EXIF and GPS metadata before upload.
  ctx.drawImage(source, 0, 0, width, height);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        canvas.width = 0;
        canvas.height = 0;
        if (!blob) {
          reject(new PhotoUnsupportedFormatError());
          return;
        }
        resolve(blob);
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Steps through the size/quality ladder until the encoded blob fits within LIMITS.uploadMaxBytes.
 * Automatically falls back from image/webp to image/jpeg if the browser cannot encode WebP.
 */
export async function prepareImageBitmap(
  source: { width: number; height: number },
  encodeFn: ImageEncoderFn,
): Promise<{ blob: Blob; contentType: "image/webp" | "image/jpeg" }> {
  let type: "image/webp" | "image/jpeg" = "image/webp";

  for (const step of IMAGE_PREP_LADDER) {
    let blob = await encodeFn(source, step.maxSide, type, step.quality);
    if (blob.type !== type) {
      type = "image/jpeg";
      blob = await encodeFn(source, step.maxSide, type, step.quality);
    }
    if (blob.size <= LIMITS.uploadMaxBytes) {
      return { blob, contentType: type };
    }
  }

  throw new PhotoTooLargeError();
}

export async function prepareImageFile(
  file: File,
): Promise<{ blob: Blob; contentType: "image/webp" | "image/jpeg" }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new PhotoUnsupportedFormatError();
  }

  try {
    return await prepareImageBitmap(bitmap, (src, maxSide, mimeType, quality) =>
      encodeBitmapOnCanvas(src as ImageBitmap, maxSide, mimeType, quality),
    );
  } finally {
    bitmap.close();
  }
}

/**
 * Uploads an image blob straight to object storage via presigned POST using XMLHttpRequest
 * so each photo tile receives real upload progress events.
 */
export function uploadBlobToPresignedPost(
  slot: UploadSlot,
  blob: Blob,
  contentType: "image/webp" | "image/jpeg",
  onProgress?: (percent: number) => void,
  signal?: AbortSignal,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Upload aborted", "AbortError"));
      return;
    }

    const formData = new FormData();
    for (const [key, value] of Object.entries(slot.fields)) {
      formData.append(key, value);
    }
    const ext = contentType === "image/webp" ? "webp" : "jpg";
    // S3/Garage presigned POST requires the file field last.
    formData.append("file", blob, `photo.${ext}`);

    const xhr = new XMLHttpRequest();
    let settled = false;

    const cleanup = () => {
      if (signal && onAbort) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const onAbort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      xhr.abort();
      reject(new DOMException("Upload aborted", "AbortError"));
    };

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    xhr.open("POST", slot.url, true);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`Upload failed with status ${xhr.status}`));
      }
    };

    xhr.onerror = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Network error during upload"));
    };
    xhr.ontimeout = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error("Upload timed out"));
    };
    xhr.onabort = () => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException("Upload aborted", "AbortError"));
    };
    xhr.timeout = 60_000;
    xhr.send(formData);
  });
}
