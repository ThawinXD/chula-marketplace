import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";
import { computeOgCardVersion } from "@/lib/og-version";

const { getCachedPublicItemViewMock } = vi.hoisted(() => ({
  getCachedPublicItemViewMock: vi.fn(),
}));

vi.mock("@/lib/cached-data", () => ({
  getCachedPublicItem: vi.fn(),
  getCachedPublicItemView: getCachedPublicItemViewMock,
  getCachedMoreFromDorm: vi.fn(),
  getSafeMeta: vi.fn(async () => ({
    categories: [{ id: 2, slug: "electronics", nameTh: "เครื่องใช้ไฟฟ้า", shortNameTh: "ไฟฟ้า" }],
    dormBuildings: [{ id: 5, slug: "champee", nameTh: "ตึกจำปี", shortNameTh: "จำปี" }],
    predefinedTags: [],
  })),
}));

import { generateMetadata } from "./page";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";
const COVER = `https://img.cu-dorm.example.com/items/${ITEM_ID}/0b7c2a8e-0000-4000-8000-000000000001`;
const item = {
  id: ITEM_ID,
  title: "พัดลมตั้งโต๊ะ Hatari 16 นิ้ว",
  priceThb: 350,
  categoryId: 2,
  dormBuildingId: 5,
  coverImageBaseUrl: COVER,
  expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
  images: [{ id: "0b7c2a8e-0000-4000-8000-000000000001", baseUrl: COVER, width: 1600, height: 1200 }],
};

async function ogImage(id = ITEM_ID) {
  const metadata = await generateMetadata({
    params: Promise.resolve({ id }),
    searchParams: Promise.resolve({}),
  } as unknown as Parameters<typeof generateMetadata>[0]);
  const images = (metadata.openGraph?.images ?? []) as Array<{ url: string; width: number; height: number }>;
  return { metadata, og: images[0], twitter: metadata.twitter?.images };
}

const cardFields = {
  title: item.title,
  priceThb: item.priceThb,
  categoryName: "เครื่องใช้ไฟฟ้า",
  dormName: "ตึกจำปี",
};

describe("listing page link-preview metadata", () => {
  beforeEach(() => {
    getCachedPublicItemViewMock.mockReset();
    getCachedPublicItemViewMock.mockResolvedValue({
      item,
      renderedAt: new Date().toISOString(),
    });
    delete process.env.OG_USE_PRODUCT_PHOTO;
    resetServerEnvCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.OG_USE_PRODUCT_PHOTO;
    resetServerEnvCache();
  });

  it("points at the generated 1200x630 card, versioned by the cover photo (photo card on by default) without Date.now()", async () => {
    vi.spyOn(Date, "now").mockImplementation(() => {
      throw new Error("Date.now must not run outside use cache");
    });

    const { og, twitter } = await ogImage();
    const v = computeOgCardVersion({ ...cardFields, coverImage: COVER });

    expect(og).toMatchObject({ url: `/og/items/${ITEM_ID}?v=${v}`, width: 1200, height: 630 });
    expect(twitter).toEqual([`/og/items/${ITEM_ID}?v=${v}`]);
    expect(og!.url).not.toContain(".webp");
  });

  it("still points at the card, with a version without the cover, when OG_USE_PRODUCT_PHOTO=false", async () => {
    process.env.OG_USE_PRODUCT_PHOTO = "false";
    resetServerEnvCache();

    const { og } = await ogImage();
    const v = computeOgCardVersion({ ...cardFields, coverImage: "" });

    expect(og).toMatchObject({ url: `/og/items/${ITEM_ID}?v=${v}`, width: 1200, height: 630 });
  });

  it("returns not-found metadata without calling getCachedPublicItemView for non-UUID IDs or expired listings", async () => {
    const badId = await ogImage("not-a-uuid");
    expect(getCachedPublicItemViewMock).not.toHaveBeenCalled();
    expect(badId.og).toBeUndefined();

    getCachedPublicItemViewMock.mockResolvedValueOnce({
      item: {
        ...item,
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
      renderedAt: new Date().toISOString(),
    });
    const expired = await ogImage();
    expect(expired.og).toBeUndefined();
  });
});
