// @vitest-environment node
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ListingOgCard, ListingOgPhotoCard, OG_PHOTO_AREA, loadOgFonts } from "./og-card";
import { renderOgCardTextImages } from "./og-text";

// Renders the real card (no mocks) to check the photo is actually drawn: ImageResponse
// accepts a WebP source but draws it blank, which is why the route re-encodes to JPEG.
describe("ListingOgPhotoCard", () => {
  it("draws the cover photo into a 1200x630 PNG", async () => {
    const jpeg = await sharp({
      create: {
        width: OG_PHOTO_AREA.width,
        height: OG_PHOTO_AREA.height,
        channels: 3,
        background: { r: 0, g: 160, b: 80 },
      },
    })
      .jpeg()
      .toBuffer();

    const res = new ImageResponse(
      (
        <ListingOgPhotoCard
          title="พัดลมตั้งโต๊ะ Hatari 16 นิ้ว สีขาว สภาพดีมาก"
          price="฿350"
          place="เครื่องใช้ไฟฟ้า · ตึกจำปี"
          host="cu-dorm.example.com"
          photoDataUrl={`data:image/jpeg;base64,${jpeg.toString("base64")}`}
        />
      ),
      { width: 1200, height: 630, fonts: await loadOgFonts() },
    );

    const png = Buffer.from(await res.arrayBuffer());
    const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    expect(info.format).toBe("raw");
    expect([info.width, info.height]).toEqual([1200, 630]);
    expect((await sharp(png).metadata()).format).toBe("png");

    const pixel = (x: number, y: number) => {
      const i = (y * info.width + x) * info.channels;
      return [data[i]!, data[i + 1]!, data[i + 2]!];
    };
    const [r, g, b] = pixel(320, 300);
    expect(r).toBeLessThan(30);
    expect(g).toBeGreaterThan(130);
    expect(b).toBeGreaterThan(50);
    expect(b).toBeLessThan(110);
    // The text panel on the right stays white behind the text.
    expect(pixel(1180, 300)).toEqual([255, 255, 255]);
  }, 30_000);

  it("preserves stacked Thai diacritics in rendered text-only and photo OG cards", async () => {
    const fonts = await loadOgFonts();
    const stackedTitle = "ที่ตั้งน้ำดื่มปั๊มอัตโนมัติ";
    const droppedTitle = "ทีตั้งน้าดืมป๊มอัตโนมัติ";

    const countTitleRegionDarkPixels = async (png: Buffer, left: number, right: number) => {
      const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
      let dark = 0;
      for (let y = 140; y < 380; y += 1) {
        for (let x = left; x < right; x += 1) {
          const i = (y * info.width + x) * info.channels;
          if (data[i]! < 120 && data[i + 1]! < 120 && data[i + 2]! < 120) {
            dark += 1;
          }
        }
      }
      return dark;
    };

    const [stackedTextImgs, droppedTextImgs] = await Promise.all([
      renderOgCardTextImages("text", { title: stackedTitle, place: "อิเล็กทรอนิกส์ · ตึกจำปี" }),
      renderOgCardTextImages("text", { title: droppedTitle, place: "อิเล็กทรอนิกส์ · ตึกจำปี" }),
    ]);

    const stackedCardPng = Buffer.from(
      await new ImageResponse(
        (
          <ListingOgCard
            title={stackedTitle}
            price="฿290"
            place="อิเล็กทรอนิกส์ · ตึกจำปี"
            host="cu-dorm.example.com"
            {...stackedTextImgs}
          />
        ),
        { width: 1200, height: 630, fonts },
      ).arrayBuffer(),
    );
    const droppedCardPng = Buffer.from(
      await new ImageResponse(
        (
          <ListingOgCard
            title={droppedTitle}
            price="฿290"
            place="อิเล็กทรอนิกส์ · ตึกจำปี"
            host="cu-dorm.example.com"
            {...droppedTextImgs}
          />
        ),
        { width: 1200, height: 630, fonts },
      ).arrayBuffer(),
    );

    expect(Buffer.compare(stackedCardPng, droppedCardPng)).not.toBe(0);
    expect(await countTitleRegionDarkPixels(stackedCardPng, 70, 1130)).toBeGreaterThan(
      await countTitleRegionDarkPixels(droppedCardPng, 70, 1130),
    );

    const jpeg = await sharp({
      create: {
        width: OG_PHOTO_AREA.width,
        height: OG_PHOTO_AREA.height,
        channels: 3,
        background: { r: 220, g: 220, b: 220 },
      },
    })
      .jpeg()
      .toBuffer();
    const photoDataUrl = `data:image/jpeg;base64,${jpeg.toString("base64")}`;

    const [stackedPhotoImgs, droppedPhotoImgs] = await Promise.all([
      renderOgCardTextImages("photo", { title: stackedTitle, place: "เสื้อผ้าและเครื่องประดับ · อื่น ๆ" }),
      renderOgCardTextImages("photo", { title: droppedTitle, place: "เสื้อผ้าและเครื่องประดับ · อื่น ๆ" }),
    ]);

    const stackedPhotoPng = Buffer.from(
      await new ImageResponse(
        (
          <ListingOgPhotoCard
            title={stackedTitle}
            price="฿290"
            place="เสื้อผ้าและเครื่องประดับ · อื่น ๆ"
            host="cu-dorm.example.com"
            photoDataUrl={photoDataUrl}
            {...stackedPhotoImgs}
          />
        ),
        { width: 1200, height: 630, fonts },
      ).arrayBuffer(),
    );
    const droppedPhotoPng = Buffer.from(
      await new ImageResponse(
        (
          <ListingOgPhotoCard
            title={droppedTitle}
            price="฿290"
            place="เสื้อผ้าและเครื่องประดับ · อื่น ๆ"
            host="cu-dorm.example.com"
            photoDataUrl={photoDataUrl}
            {...droppedPhotoImgs}
          />
        ),
        { width: 1200, height: 630, fonts },
      ).arrayBuffer(),
    );

    expect(Buffer.compare(stackedPhotoPng, droppedPhotoPng)).not.toBe(0);
    expect(await countTitleRegionDarkPixels(stackedPhotoPng, 690, 1140)).toBeGreaterThan(
      await countTitleRegionDarkPixels(droppedPhotoPng, 690, 1140),
    );
  }, 30_000);
});
