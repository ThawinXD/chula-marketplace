import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetServerEnvCache } from "@/lib/env";

const { getCachedPublicItemMock, getCachedMetaMock, imageResponseCalls } = vi.hoisted(() => ({
  getCachedPublicItemMock: vi.fn(),
  getCachedMetaMock: vi.fn(),
  imageResponseCalls: [] as Array<{ element: unknown; options: Record<string, unknown> }>,
}));

vi.mock("next/og", () => ({
  ImageResponse: class MockImageResponse extends Response {
    constructor(element: unknown, options: Record<string, unknown> = {}) {
      imageResponseCalls.push({ element, options });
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
  loadOgFonts: vi.fn(async () => [
    { name: "IBM Plex Sans Thai", data: new ArrayBuffer(4), weight: 400, style: "normal" },
  ]),
}));

import { GET } from "./route";

describe("GET /og/items/[id]", () => {
  beforeEach(() => {
    imageResponseCalls.length = 0;
    getCachedPublicItemMock.mockReset();
    getCachedMetaMock.mockReset();
    process.env.API_BASE_URL = "http://127.0.0.1:8080/v1";
    process.env.INTERNAL_API_TOKEN = "test-internal-token";
    process.env.GOOGLE_CLIENT_ID = "test-client.apps.googleusercontent.com";
    process.env.GOOGLE_CLIENT_SECRET = "test-secret";
    process.env.OAUTH_COOKIE_SECRET = "0123456789abcdef0123456789abcdef";
    process.env.NEXT_PUBLIC_WEB_BASE_URL = "https://cu-dorm.example.com";
    resetServerEnvCache();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a text-only 1200x630 PNG with clipped Thai title, price, place, and host (never photos or seller PII)", async () => {
    getCachedPublicItemMock.mockResolvedValue({
      id: "item-1",
      title: "ที่ตั้งน้ำดื่มปั๊มอัตโนมัติพร้อมสายชาร์จสภาพใหม่มากใช้งานแค่หนึ่งสัปดาห์ในหอพักจุฬาฯ",
      priceThb: 0,
      categoryId: 2,
      dormBuildingId: 5,
      coverImageBaseUrl: "http://img.localhost:3902/items/item-1/secret-photo",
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

    const res = await GET(new Request("https://cu-dorm.example.com/og/items/item-1"), {
      params: Promise.resolve({ id: "item-1" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    expect(res.headers.get("cache-control")).toContain("max-age=300");
    expect(imageResponseCalls).toHaveLength(1);

    const call = imageResponseCalls[0]!;
    expect(call.options.width).toBe(1200);
    expect(call.options.height).toBe(630);
    const props = (call.element as { props: Record<string, string> }).props;
    expect(props.price).toBe("฿0");
    expect(props.place).toBe("เครื่องใช้ไฟฟ้า · ตึกจำปี");
    expect(props.host).toBe("cu-dorm.example.com");
    expect(props.title.length).toBeLessThanOrEqual(60);
    expect(props.title.endsWith("…")).toBe(true);
    const serialized = JSON.stringify(props);
    expect(serialized).not.toContain("secret-photo");
    expect(serialized).not.toContain("นิสิต สมชาย");
  });

  it("omits dorm separator when listing has no dorm building", async () => {
    getCachedPublicItemMock.mockResolvedValue({
      id: "item-2",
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

    const res = await GET(new Request("https://cu-dorm.example.com/og/items/item-2"), {
      params: Promise.resolve({ id: "item-2" }),
    });

    expect(res.status).toBe(200);
    const props = (imageResponseCalls[0]!.element as { props: Record<string, string> }).props;
    expect(props.price).toBe("฿120");
    expect(props.place).toBe("หนังสือและอุปกรณ์เรียน");
  });

  it("falls back to default PNG when listing is ended or missing", async () => {
    getCachedPublicItemMock.mockResolvedValue(null);

    const res = await GET(new Request("https://cu-dorm.example.com/og/items/missing"), {
      params: Promise.resolve({ id: "missing" }),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/png");
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG magic signature: 89 50 4E 47
    expect(Array.from(bytes.slice(0, 4))).toEqual([137, 80, 78, 71]);
  });
});
