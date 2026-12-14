import { LIMITS } from "@chula-marketplace/shared";
import { describe, expect, it, vi } from "vitest";
import {
  IMAGE_PREP_LADDER,
  PhotoTooLargeError,
  prepareImageBitmap,
} from "./prepare-image";

function fakeBlob(size: number, type: string): Blob {
  return { size, type } as unknown as Blob;
}

describe("prepareImageBitmap", () => {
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
});
