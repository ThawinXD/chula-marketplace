// @vitest-environment node
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  OG_PHOTO_CARD_TEXT,
  OG_TEXT_CARD_TEXT,
  renderOgCardTextImages,
  renderOgTextImage,
} from "./og-text";

async function countInkPixels(dataUrl: string): Promise<{ width: number; height: number; inkPixels: number }> {
  const png = Buffer.from(dataUrl.split(",")[1]!, "base64");
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  let inkPixels = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i]! > 20) inkPixels += 1;
  }
  return { width: info.width, height: info.height, inkPixels };
}

describe("renderOgTextImage", () => {
  it("renders stacked Thai vowel + tone marks instead of dropping them", async () => {
    const pairs: Array<[string, string]> = [
      ["ที่", "ที"],
      ["ดื่ม", "ดืม"],
      ["ปั๊ม", "ป๊ม"],
      ["น้ำ", "น้า"],
    ];

    for (const [withStackedMark, withoutMark] of pairs) {
      const stacked = await renderOgTextImage({
        text: withStackedMark,
        fontSize: 56,
        weight: 600,
        color: "#1E1A1D",
        maxWidth: 1056,
      });
      const stripped = await renderOgTextImage({
        text: withoutMark,
        fontSize: 56,
        weight: 600,
        color: "#1E1A1D",
        maxWidth: 1056,
      });

      expect(stacked, withStackedMark).not.toBeNull();
      expect(stripped, withoutMark).not.toBeNull();
      const stackedStats = await countInkPixels(stacked!.dataUrl);
      const strippedStats = await countInkPixels(stripped!.dataUrl);

      expect(stacked!.dataUrl, `${withStackedMark} vs ${withoutMark}`).not.toBe(stripped!.dataUrl);
      expect(stackedStats.inkPixels, `${withStackedMark} should draw more ink than ${withoutMark}`).toBeGreaterThan(
        strippedStats.inkPixels,
      );
    }
  }, 15_000);

  it("wraps unspaced Thai titles on word boundaries within maxWidth", async () => {
    const photoTitle = await renderOgTextImage({
      ...OG_PHOTO_CARD_TEXT.title,
      text: "โต๊ะญี่ปุ่นพับได้ขนาดใหญ่ลายไม้สีอ่อนแข็งแรงมากใช้เรียน…",
    });

    expect(photoTitle).not.toBeNull();
    expect(photoTitle!.width).toBeLessThanOrEqual(OG_PHOTO_CARD_TEXT.title.maxWidth);
    expect(photoTitle!.height).toBeLessThanOrEqual(190);
  }, 15_000);

  it("clamps overflowing multi-word and single-token titles cleanly within maxLines", async () => {
    const longWords = await renderOgTextImage({
      ...OG_TEXT_CARD_TEXT.title,
      text: "ที่ตั้งน้ำดื่มปั๊มอัตโนมัติ ปั๊มน้ำที่ตั้งง่ายพร้อมสายชาร์จ ".repeat(4),
    });
    expect(longWords).not.toBeNull();
    expect(longWords!.width).toBeLessThanOrEqual(OG_TEXT_CARD_TEXT.title.maxWidth);
    expect(longWords!.height).toBeLessThanOrEqual(182);

    const wideToken = await renderOgTextImage({
      ...OG_PHOTO_CARD_TEXT.title,
      text: "W".repeat(60),
    });
    expect(wideToken).not.toBeNull();
    expect(wideToken!.width).toBeLessThanOrEqual(OG_PHOTO_CARD_TEXT.title.maxWidth);
    expect(wideToken!.height).toBeLessThanOrEqual(190);

    const unspacedThaiMarks = await renderOgTextImage({
      ...OG_PHOTO_CARD_TEXT.title,
      text: "กิ๊".repeat(30),
    });
    expect(unspacedThaiMarks).not.toBeNull();
    expect(unspacedThaiMarks!.width).toBeLessThanOrEqual(OG_PHOTO_CARD_TEXT.title.maxWidth);
    expect(unspacedThaiMarks!.height).toBeLessThanOrEqual(190);
  }, 15_000);

  it("escapes XML/Pango markup characters and strips control characters", async () => {
    const rendered = await renderOgTextImage({
      ...OG_TEXT_CARD_TEXT.title,
      text: 'เคส <iPhone 15> & สายชาร์จ "แท้" \'100%\'\x00\n\t',
    });

    expect(rendered).not.toBeNull();
    expect(rendered!.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    const meta = await sharp(Buffer.from(rendered!.dataUrl.split(",")[1]!, "base64")).metadata();
    expect(meta.format).toBe("png");
    expect(meta.width).toBe(rendered!.width);
    expect(meta.height).toBe(rendered!.height);
  }, 15_000);

  it("returns null for empty input and renders both card text slots", async () => {
    await expect(
      renderOgTextImage({
        ...OG_TEXT_CARD_TEXT.title,
        text: "   \n\t  ",
      }),
    ).resolves.toBeNull();

    const both = await renderOgCardTextImages("photo", {
      title: "ที่ตั้งน้ำดื่มปั๊มอัตโนมัติ",
      place: "เสื้อผ้าและเครื่องประดับ · อื่น ๆ",
    });
    expect(both.titleImage).not.toBeNull();
    expect(both.placeImage).not.toBeNull();
    expect(both.titleImage!.width).toBeLessThanOrEqual(OG_PHOTO_CARD_TEXT.title.maxWidth);
    expect(both.placeImage!.width).toBeLessThanOrEqual(OG_PHOTO_CARD_TEXT.place.maxWidth);
  }, 15_000);
});
