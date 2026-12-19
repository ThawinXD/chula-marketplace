import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import { computeOgCardVersion } from "@/lib/og-version";

const { getCachedPublicItemMock } = vi.hoisted(() => ({ getCachedPublicItemMock: vi.fn() }));

vi.mock("@/lib/cached-data", () => ({
  getCachedPublicItem: getCachedPublicItemMock,
  getCachedPublicItemView: vi.fn(),
  getCachedMoreFromDorm: vi.fn(),
  getSafeMeta: vi.fn(async () => ({
    categories: [{ id: 2, slug: "electronics", nameTh: "เครื่องใช้ไฟฟ้า", shortNameTh: "ไฟฟ้า" }],
    dormBuildings: [{ id: 5, slug: "champee", nameTh: "ตึกจำปี", shortNameTh: "จำปี" }],
    predefinedTags: [],
  })),
}));

import { generateMetadata } from "./page";

const COVER = "https://img.cu-dorm.example.com/items/item-1/0b7c2a8e-0000-4000-8000-000000000001";
const item = {
  id: "item-1",
  title: "พัดลมตั้งโต๊ะ Hatari 16 นิ้ว",
  priceThb: 350,
  categoryId: 2,
  dormBuildingId: 5,
  coverImageBaseUrl: COVER,
  images: [{ id: "0b7c2a8e-0000-4000-8000-000000000001", baseUrl: COVER, width: 1600, height: 1200 }],
};

async function ogImage() {
  const metadata = await generateMetadata({
    params: Promise.resolve({ id: "item-1" }),
    searchParams: Promise.resolve({}),
  } as unknown as Parameters<typeof generateMetadata>[0]);
  const images = metadata.openGraph?.images as Array<{ url: string; width: number; height: number }>;
  return { og: images[0]!, twitter: metadata.twitter?.images };
}

const cardFields = {
  title: item.title,
  priceThb: item.priceThb,
  categoryName: "เครื่องใช้ไฟฟ้า",
  dormName: "ตึกจำปี",
};

describe("listing page link-preview metadata", () => {
  beforeEach(() => {
    getCachedPublicItemMock.mockReset();
    getCachedPublicItemMock.mockResolvedValue(item);
    delete process.env.OG_USE_PRODUCT_PHOTO;
    resetServerEnvCache();
  });

  afterEach(() => {
    delete process.env.OG_USE_PRODUCT_PHOTO;
    resetServerEnvCache();
  });

  it("points at the generated 1200x630 card, versioned by the cover photo (photo card on by default)", async () => {
    const { og, twitter } = await ogImage();
    const v = computeOgCardVersion({ ...cardFields, coverImage: COVER });

    expect(og).toMatchObject({ url: `/og/items/item-1?v=${v}`, width: 1200, height: 630 });
    expect(twitter).toEqual([`/og/items/item-1?v=${v}`]);
    expect(og.url).not.toContain(".webp");
  });

  it("still points at the card, with a version without the cover, when OG_USE_PRODUCT_PHOTO=false", async () => {
    process.env.OG_USE_PRODUCT_PHOTO = "false";
    resetServerEnvCache();

    const { og } = await ogImage();
    const v = computeOgCardVersion({ ...cardFields, coverImage: "" });

    expect(og).toMatchObject({ url: `/og/items/item-1?v=${v}`, width: 1200, height: 630 });
  });
});
