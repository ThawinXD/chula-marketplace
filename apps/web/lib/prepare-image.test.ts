import { LIMITS } from "@chula-marketplace/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IMAGE_PREP_LADDER,
  PhotoTooLargeError,
  prepareImageBitmap,
  prepareImageFile,
} from "./prepare-image";

function fakeBlob(size: number, type: string): Blob {
  return { size, type } as unknown as Blob;
}

describe("prepareImageBitmap", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("returns on the first step when WebP output fits within 3 MB", async () => {
    const encode = vi.fn().mockResolvedValueOnce(fakeBlob(400_000, "image/webp"));
    const result = await prepareImageBitmap({ width: 4000, height: 3000 }, encode);
    expect(result.contentType).toBe("image/webp");
    expect(encode).toHaveBeenCalledTimes(1);
    expect(encode).toHaveBeenCalledWith(
      { width: 4000, height: 3000 },
      IMAGE_PREP_LADDER[0].maxSide,
      "image/webp",
      IMAGE_PREP_LADDER[0].quality,
    );
  });

  it("falls back to JPEG when browser returns PNG instead of WebP", async () => {
    const encode = vi
      .fn()
      .mockResolvedValueOnce(fakeBlob(500_000, "image/png"))
      .mockResolvedValueOnce(fakeBlob(300_000, "image/jpeg"));

    const result = await prepareImageBitmap({ width: 2000, height: 1500 }, encode);
    expect(result.contentType).toBe("image/jpeg");
    expect(encode).toHaveBeenCalledTimes(2);
  });

  it("steps down the ladder and throws PhotoTooLargeError if still over 3 MB", async () => {
    const encode = vi
      .fn()
      .mockResolvedValue(fakeBlob(LIMITS.uploadMaxBytes + 1, "image/webp"));

    await expect(
      prepareImageBitmap({ width: 8000, height: 6000 }, encode),
    ).rejects.toBeInstanceOf(PhotoTooLargeError);
    expect(encode).toHaveBeenCalledTimes(IMAGE_PREP_LADDER.length);
  });

  it("fills transparent pixels white on JPEG fallback and releases temporary canvas buffers", async () => {
    const fillRect = vi.fn();
    const drawImage = vi.fn();
    const fakeCtx = { fillStyle: "", fillRect, drawImage };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => fakeCtx),
      toBlob: vi.fn((cb: (b: Blob | null) => void, mime: string) => {
        cb(fakeBlob(1234, mime === "image/webp" ? "image/png" : "image/jpeg"));
      }),
    };
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation(((tag: string) =>
      tag === "canvas" ? fakeCanvas : origCreateElement(tag)) as typeof document.createElement);
    const close = vi.fn();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 800, height: 600, close })),
    );

    const file = new File([new Uint8Array([1, 2])], "transparent.png", { type: "image/png" });
    const result = await prepareImageFile(file);

    expect(result.contentType).toBe("image/jpeg");
    expect(fakeCtx.fillStyle).toBe("#ffffff");
    expect(fillRect).toHaveBeenCalledWith(0, 0, 800, 600);
    expect(fakeCanvas.width).toBe(0);
    expect(fakeCanvas.height).toBe(0);
    expect(close).toHaveBeenCalledTimes(1);
  });
});
