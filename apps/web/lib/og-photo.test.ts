// @vitest-environment node
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchOgPhotoDataUrl } from "./og-photo";

const IMG_BASE = "https://img.cu-dorm.example.com";
const PHOTO_URL = `${IMG_BASE}/items/item-1/0b7c2a8e-0000-4000-8000-000000000001-full.webp`;
const fetchMock = vi.fn<typeof fetch>();

const opts = { imageBaseUrl: IMG_BASE, width: 640, height: 614 };

async function webp(width: number, height: number): Promise<Uint8Array<ArrayBuffer>> {
  const buf = await sharp({
    create: { width, height, channels: 3, background: { r: 10, g: 120, b: 200 } },
  })
    .webp()
    .toBuffer();
  return new Uint8Array(buf) as Uint8Array<ArrayBuffer>;
}

describe("fetchOgPhotoDataUrl", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a JPEG data URL cropped to the requested size (cover)", async () => {
    // A tall photo still fills the wide area exactly.
    fetchMock.mockResolvedValue(new Response(await webp(600, 1400), { status: 200 }));

    const dataUrl = await fetchOgPhotoDataUrl(PHOTO_URL, opts);

    expect(dataUrl?.startsWith("data:image/jpeg;base64,")).toBe(true);
    const meta = await sharp(Buffer.from(dataUrl!.split(",")[1]!, "base64")).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["jpeg", 640, 614]);
    const init = fetchMock.mock.calls[0]![1]!;
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("returns null when the photo doesn't arrive before the timeout", async () => {
    fetchMock.mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
        }),
    );

    const started = Date.now();
    await expect(fetchOgPhotoDataUrl(PHOTO_URL, { ...opts, timeoutMs: 50 })).resolves.toBeNull();
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("returns null when the declared or streamed body is over the size cap", async () => {
    const body = await webp(400, 300);
    fetchMock.mockResolvedValueOnce(
      new Response(body, { status: 200, headers: { "Content-Length": "999999999" } }),
    );
    await expect(fetchOgPhotoDataUrl(PHOTO_URL, opts)).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response(body, { status: 200 }));
    await expect(
      fetchOgPhotoDataUrl(PHOTO_URL, { ...opts, maxBytes: body.byteLength - 1 }),
    ).resolves.toBeNull();
  });

  it("returns null for error statuses, undecodable bytes, and network errors", async () => {
    fetchMock.mockResolvedValueOnce(new Response("gone", { status: 404 }));
    await expect(fetchOgPhotoDataUrl(PHOTO_URL, opts)).resolves.toBeNull();

    fetchMock.mockResolvedValueOnce(new Response(new Uint8Array([1, 2, 3, 4]), { status: 200 }));
    await expect(fetchOgPhotoDataUrl(PHOTO_URL, opts)).resolves.toBeNull();

    fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
    await expect(fetchOgPhotoDataUrl(PHOTO_URL, opts)).resolves.toBeNull();
  });

  it("never fetches a URL outside the image CDN", async () => {
    await expect(
      fetchOgPhotoDataUrl("https://img.cu-dorm.example.com.evil.test/x-full.webp", opts),
    ).resolves.toBeNull();
    await expect(fetchOgPhotoDataUrl("http://127.0.0.1:3900/x-full.webp", opts)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
