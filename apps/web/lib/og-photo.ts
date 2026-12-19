import "server-only";
import sharp from "sharp";

/** Longest wait for the cover photo before the card falls back to text only. */
export const OG_PHOTO_TIMEOUT_MS = 3000;
/** Largest photo body read; stored full-size WebP images are far smaller. */
export const OG_PHOTO_MAX_BYTES = 5 * 1024 * 1024;

/**
 * Fetches a listing's stored WebP photo from the image CDN and returns it as a
 * JPEG data URL cropped to `width` x `height` (cover), ready for ImageResponse.
 *
 * ImageResponse accepts WebP but draws it blank, so the photo is re-encoded here
 * (in this function only: it never goes through Vercel's image optimizer).
 * Returns null on any failure so the caller can fall back to the text card:
 * a URL outside the image CDN, a redirect, a non-2xx status, a body over the
 * size cap, a timeout, or a photo that can't be decoded.
 */
export async function fetchOgPhotoDataUrl(
  photoUrl: string,
  options: {
    imageBaseUrl: string;
    width: number;
    height: number;
    timeoutMs?: number;
    maxBytes?: number;
  },
): Promise<string | null> {
  const { imageBaseUrl, width, height } = options;
  const timeoutMs = options.timeoutMs ?? OG_PHOTO_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? OG_PHOTO_MAX_BYTES;

  if (!photoUrl.startsWith(`${imageBaseUrl}/`)) return null;

  try {
    const res = await fetch(photoUrl, {
      signal: AbortSignal.timeout(timeoutMs),
      redirect: "error",
      cache: "no-store",
    });
    if (!res.ok || !res.body) {
      await res.body?.cancel().catch(() => {});
      return null;
    }
    const declared = Number(res.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBytes) {
      await res.body.cancel().catch(() => {});
      return null;
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
    if (total === 0) return null;

    const jpeg = await sharp(Buffer.concat(chunks), { limitInputPixels: 40_000_000 })
      .resize(width, height, { fit: "cover", position: "centre" })
      .flatten({ background: "#FFFFFF" })
      .jpeg({ quality: 85 })
      .toBuffer();
    return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
  } catch {
    return null;
  }
}
