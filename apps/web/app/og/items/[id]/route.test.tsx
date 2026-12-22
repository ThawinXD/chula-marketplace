// @vitest-environment node
import { AsyncLocalStorage } from "node:async_hooks";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { resetServerEnvCache } from "@/lib/env";

type RecordedImageResponse = { element: unknown; options: Record<string, unknown> };

const runCallsStore = new AsyncLocalStorage<RecordedImageResponse[]>();

const { getCachedPublicItemMock, getCachedMetaMock, state } = vi.hoisted(() => ({
  getCachedPublicItemMock: vi.fn(),
  getCachedMetaMock: vi.fn(),
  state: { currentCalls: [] as RecordedImageResponse[] },
}));

vi.mock("next/og", () => ({
  ImageResponse: class MockImageResponse extends Response {
    constructor(element: unknown, options: Record<string, unknown> = {}) {
      (runCallsStore.getStore() ?? state.currentCalls).push({ element, options });
      super(new Uint8Array([137, 80, 78, 71]), {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          ...((options.headers as Record<string, string> | undefined) ?? {}),
        },
      });
    }
  },
}));

vi.mock("@/lib/cached-data", () => ({
  getCachedPublicItem: getCachedPublicItemMock,
  getCachedMeta: getCachedMetaMock,
}));

vi.mock("@/lib/og-card", () => ({
  ListingOgCard: (props: Record<string, unknown>) => ({ type: "ListingOgCard", props }),
  ListingOgPhotoCard: (props: Record<string, unknown>) => ({ type: "ListingOgPhotoCard", props }),
  OG_PHOTO_AREA: { width: 640, height: 614 },
  loadOgFonts: vi.fn(async () => [
    { name: "IBM Plex Sans Thai", data: new ArrayBuffer(4), weight: 400, style: "normal" },
  ]),
}));

import { GET } from "./route";

const ITEM_1_ID = "11111111-1111-4111-8111-111111111111";
const ITEM_2_ID = "22222222-2222-4222-8222-222222222222";
const MISSING_ITEM_ID = "33333333-3333-4333-8333-333333333333";
const IMG_BASE = "https://img.cu-dorm.example.com";
const COVER = `${IMG_BASE}/items/${ITEM_1_ID}/0b7c2a8e-0000-4000-8000-000000000001`;
const fetchMock = vi.fn<typeof fetch>();

const META = {
  categories: [{ id: 2, slug: "electronics", nameTh: "เครื่องใช้ไฟฟ้า", shortNameTh: "ไฟฟ้า" }],
  dormBuildings: [{ id: 5, slug: "champee", nameTh: "ตึกจำปี", shortNameTh: "จำปี" }],
  tags: [],
};

function liveItem(overrides: Record<string, unknown> = {}) {
  return {
    id: ITEM_1_ID,
    title: "พัดลมตั้งโต๊ะ Hatari 16 นิ้ว",
    priceThb: 350,
    categoryId: 2,
    dormBuildingId: 5,
    coverImageBaseUrl: COVER,
    images: [{ id: "0b7c2a8e-0000-4000-8000-000000000001", baseUrl: COVER, width: 1600, height: 1200 }],
    sellerName: "นิสิต สมชาย",
    sellerAvatarUrl: `${IMG_BASE}/avatars/u/1`,
    expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
    ...overrides,
  };
}

async function webpPhoto(): Promise<Uint8Array<ArrayBuffer>> {
  const buf = await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 200, g: 30, b: 30 } },
  })
    .webp()
    .toBuffer();
  return new Uint8Array(buf) as Uint8Array<ArrayBuffer>;
}

async function invokeGet(request: Request, id: string) {
  const calls: RecordedImageResponse[] = [];
  state.currentCalls = calls;
  return runCallsStore.run(calls, () =>
    GET(request, {
      params: Promise.resolve({ id }),
    }),
  );
}

async function getCard(id = ITEM_1_ID) {
  return invokeGet(new Request(`https://cu-dorm.example.com/og/items/${id}`), id);
}

function renderedCard() {
  expect(state.currentCalls).toHaveLength(1);
  const element = state.currentCalls[0]!.element as {
    type: { name: string };
    props: Record<string, string>;
  };
  // The element's type is the (mocked) card component itself.
  return { type: element.type.name, props: element.props };
}

describe("GET /og/items/[id]", { timeout: 15_000 }, () => {
  beforeEach(() => {
    state.currentCalls = [];
    getCachedPublicItemMock.mockReset();
    getCachedMetaMock.mockReset();
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    process.env.OAUTH_COOKIE_SECRET = "0123456789abcdef0123456789abcdef";
    process.env.NEXT_PUBLIC_WEB_BASE_URL = "https://cu-dorm.example.com";
    process.env.NEXT_PUBLIC_IMG_BASE = IMG_BASE;
    delete process.env.OG_USE_PRODUCT_PHOTO;
    resetServerEnvCache();
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete process.env.OG_USE_PRODUCT_PHOTO;
    resetServerEnvCache();
  });

  it("renders the text-only 1200x630 card when OG_USE_PRODUCT_PHOTO=false (no photo fetched, no seller PII)", async () => {
    process.env.OG_USE_PRODUCT_PHOTO = "false";
    resetServerEnvCache();
    getCachedPublicItemMock.mockResolvedValue({
      id: ITEM_1_ID,
      title: "ที่ตั้งน้ำดื่มปั๊มอัตโนมัติพร้อมสายชาร์จสภาพใหม่มากใช้งานแค่หนึ่งสัปดาห์ในหอพักจุฬาฯ",
      priceThb: 0,
      categoryId: 2,
      dormBuildingId: 5,
      coverImageBaseUrl: `http://img.localhost:3902/items/${ITEM_1_ID}/secret-photo`,
      seller: {
        publicName: "นิสิต สมชาย",
        avatarUrl: "http://img.localhost:3902/avatars/u/1",
        isChulaVerified: true,
      },
    });
    getCachedMetaMock.mockResolvedValue({
      categories: [{ id: 2, slug: "electronics", nameTh: "เครื่องใช้ไฟฟ้า", shortNameTh: "ไฟฟ้า" }],
      dormBuildings: [{ id: 5, slug: "champee", nameTh: "ตึกจำปี", shortNameTh: "จำปี" }],
      tags: [],
    });

    const res = await invokeGet(
      new Request(`https://cu-dorm.example.com/og/items/${ITEM_1_ID}`),
      ITEM_1_ID,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("max-age=300");
    expect(state.currentCalls).toHaveLength(1);

    const call = state.currentCalls[0]!;
    expect(call.options.width).toBe(1200);
    expect(call.options.height).toBe(630);
    const props = (call.element as {
      props: {
        title: string;
        price: string;
        place: string;
        host: string;
        titleImage?: { dataUrl: string; width: number; height: number } | null;
        placeImage?: { dataUrl: string; width: number; height: number } | null;
      };
    }).props;
    expect(props.price).toBe("฿0");
    expect(props.place).toBe("เครื่องใช้ไฟฟ้า · ตึกจำปี");
    expect(props.host).toBe("cu-dorm.example.com");
    expect(props.title.length).toBeLessThanOrEqual(60);
    expect(props.title.endsWith("…")).toBe(true);
    expect(props.titleImage?.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(props.titleImage?.width).toBeLessThanOrEqual(1056);
    expect(props.placeImage?.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(props.placeImage?.width).toBeLessThanOrEqual(740);
    const serialized = JSON.stringify(props);
    expect(serialized).not.toContain("secret-photo");
    expect(serialized).not.toContain("นิสิต สมชาย");
    expect(renderedCard().type).toBe("ListingOgCard");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("renders the photo card (by default) with the cover photo fetched from the image CDN and re-encoded as JPEG", async () => {
    getCachedPublicItemMock.mockResolvedValue(liveItem());
    getCachedMetaMock.mockResolvedValue(META);
    fetchMock.mockResolvedValue(
      new Response(await webpPhoto(), { status: 200, headers: { "Content-Type": "image/webp" } }),
    );

    const res = await getCard();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0]![0])).toBe(`${COVER}-full.webp`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300, s-maxage=300");

    const options = state.currentCalls[0]!.options;
    expect(options.width).toBe(1200);
    expect(options.height).toBe(630);
    const card = renderedCard();
    expect(card.type).toBe("ListingOgPhotoCard");
    expect(card.props.title).toBe("พัดลมตั้งโต๊ะ Hatari 16 นิ้ว");
    expect(card.props.price).toBe("฿350");
    expect(card.props.place).toBe("เครื่องใช้ไฟฟ้า · ตึกจำปี");
    expect(card.props.host).toBe("cu-dorm.example.com");
    const titleImg = card.props.titleImage as unknown as { dataUrl: string; width: number; height: number } | null;
    const placeImg = card.props.placeImage as unknown as { dataUrl: string; width: number; height: number } | null;
    expect(titleImg?.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(titleImg?.width).toBeLessThanOrEqual(444);
    expect(placeImg?.dataUrl.startsWith("data:image/png;base64,")).toBe(true);
    expect(placeImg?.width).toBeLessThanOrEqual(444);

    const dataUrl = card.props.photoDataUrl!;
    expect(dataUrl.startsWith("data:image/jpeg;base64,")).toBe(true);
    const photo = await sharp(Buffer.from(dataUrl.split(",")[1]!, "base64")).metadata();
    expect(photo.format).toBe("jpeg");
    expect([photo.width, photo.height]).toEqual([640, 614]);

    const textProps = JSON.stringify({ ...card.props, photoDataUrl: undefined });
    expect(textProps).not.toContain("นิสิต สมชาย");
    expect(textProps).not.toContain("avatars");
  });

  it("falls back to the text card when the listing has no photo", async () => {
    getCachedPublicItemMock.mockResolvedValue(liveItem({ coverImageBaseUrl: "", images: [] }));
    getCachedMetaMock.mockResolvedValue(META);

    const res = await getCard();

    expect(res.status).toBe(200);
    expect(renderedCard().type).toBe("ListingOgCard");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to the text card when the photo is missing on the CDN", async () => {
    getCachedPublicItemMock.mockResolvedValue(liveItem());
    getCachedMetaMock.mockResolvedValue(META);
    fetchMock.mockResolvedValue(new Response("not found", { status: 404 }));

    const res = await getCard();

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(renderedCard().type).toBe("ListingOgCard");
    expect(res.headers.get("cache-control")).toContain("stale-while-revalidate");
  });

  it("falls back to the text card when the photo fetch times out", async () => {
    getCachedPublicItemMock.mockResolvedValue(liveItem());
    getCachedMetaMock.mockResolvedValue(META);
    fetchMock.mockRejectedValue(new DOMException("The operation timed out.", "TimeoutError"));

    const res = await getCard();

    expect(res.status).toBe(200);
    expect(renderedCard().type).toBe("ListingOgCard");
    const init = fetchMock.mock.calls[0]![1]!;
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("falls back to the text card when the photo can't be decoded", async () => {
    getCachedPublicItemMock.mockResolvedValue(liveItem());
    getCachedMetaMock.mockResolvedValue(META);
    fetchMock.mockResolvedValue(
      new Response(new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]), { status: 200 }),
    );

    const res = await getCard();

    expect(res.status).toBe(200);
    expect(renderedCard().type).toBe("ListingOgCard");
  });

  it("never fetches a cover URL outside the image CDN", async () => {
    getCachedPublicItemMock.mockResolvedValue(
      liveItem({ coverImageBaseUrl: "http://169.254.169.254/latest/meta-data/x" }),
    );
    getCachedMetaMock.mockResolvedValue(META);

    await getCard();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(renderedCard().type).toBe("ListingOgCard");
  });

  it("omits dorm separator when listing has no dorm building", async () => {
    getCachedPublicItemMock.mockResolvedValue({
      id: ITEM_2_ID,
      title: "หนังสือแคลคูลัส 1",
      priceThb: 120,
      categoryId: 1,
      dormBuildingId: null,
    });
    getCachedMetaMock.mockResolvedValue({
      categories: [{ id: 1, slug: "books", nameTh: "หนังสือและอุปกรณ์เรียน", shortNameTh: "หนังสือ" }],
      dormBuildings: [],
      tags: [],
    });

    const res = await invokeGet(
      new Request(`https://cu-dorm.example.com/og/items/${ITEM_2_ID}`),
      ITEM_2_ID,
    );

    expect(res.status).toBe(200);
    const props = (state.currentCalls[0]!.element as { props: Record<string, string> }).props;
    expect(props.price).toBe("฿120");
    expect(props.place).toBe("หนังสือและอุปกรณ์เรียน");
  });

  it("serves the default PNG, not the photo card, once a still-cached listing has expired", async () => {
    getCachedPublicItemMock.mockResolvedValue(
      liveItem({ expiresAt: new Date(Date.now() - 60_000).toISOString() }),
    );
    getCachedMetaMock.mockResolvedValue(META);

    const res = await getCard();

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(state.currentCalls.every((c) => (c.element as { type: { name: string } }).type.name !== "ListingOgPhotoCard")).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to default PNG (never the photo) when listing is ended, missing, or ID is not a UUID", async () => {
    const invalidIdRes = await invokeGet(
      new Request("https://cu-dorm.example.com/og/items/not-a-uuid"),
      "not-a-uuid",
    );
    expect(invalidIdRes.status).toBe(200);
    expect(getCachedPublicItemMock).not.toHaveBeenCalled();

    getCachedPublicItemMock.mockResolvedValue(null);

    const res = await invokeGet(
      new Request(`https://cu-dorm.example.com/og/items/${MISSING_ITEM_ID}`),
      MISSING_ITEM_ID,
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG magic signature: 89 50 4E 47
    expect(Array.from(bytes.slice(0, 4))).toEqual([137, 80, 78, 71]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
