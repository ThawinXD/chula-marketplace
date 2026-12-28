import {
  LIMITS,
  RUNTIME_LIMIT_DEFAULTS,
  type BrowseResponse,
  type ItemCard as ItemCardData,
  type MetaResponse,
} from "@chula-marketplace/shared";
import { cleanup, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const status = vi.hoisted(() => ({ isOffline: false }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/ui/listing-image", () => ({
  ListingImage: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));

vi.mock("@/components/layout/banner-placement", () => ({ MobileBannerSlot: () => null }));

vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({
    status: status.isOffline ? "down" : "ok",
    isOffline: status.isOffline,
    isSearchDegraded: false,
    maintenanceBanner: null,
    announcement: null,
    dismissAnnouncement: vi.fn(),
  }),
}));

const { BrowseView } = await import("./browse-view");

const META: MetaResponse = {
  categories: [
    { id: 2, slug: "appliances", nameTh: "เครื่องใช้ไฟฟ้า", shortNameTh: "เครื่องใช้ไฟฟ้า", nameEn: "Appliances" },
  ],
  dormBuildings: [
    { id: 1, slug: "champi", nameTh: "ตึกจำปี", shortNameTh: "จำปี", nameEn: "Champi" },
    { id: 2, slug: "champa", nameTh: "ตึกจำปา", shortNameTh: "จำปา", nameEn: "Champa" },
  ],
  predefinedTags: [],
  limits: { ...LIMITS, ...RUNTIME_LIMIT_DEFAULTS },
  policyVersions: { tos: "1", privacy: "1" },
};

const ITEM: ItemCardData = {
  id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  title: "ตู้เย็นมินิ 1.7 คิว",
  priceThb: 2300,
  categoryId: 2,
  dormBuildingId: 2,
  coverImageBaseUrl: "https://img.example.test/items/x/y",
  sellerVerified: false,
  publishedAt: "2026-12-16T08:00:00.000Z",
};

function responseOf(items: ItemCardData[]): BrowseResponse {
  return { items, page: 1, limit: 24, total: items.length, source: "search" };
}

describe("BrowseView", () => {
  beforeEach(() => {
    status.isOffline = false;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });
  afterEach(cleanup);

  it("shows an empty search without a count, a sort button or a card, then other dorms after a divider", () => {
    const { container } = render(
      <BrowseView
        meta={META}
        response={responseOf([])}
        filters={{ q: "ตู้เย็นสองประตู", dorm: "champi", maxPrice: 1000 }}
        heading="ผลการค้นหา “ตู้เย็นสองประตู”"
        suggestionWordText="ตู้เย็น"
        otherDormWordText="ตู้เย็น"
        otherDormItems={[ITEM]}
      />,
    );

    expect(screen.queryByText(/^พบ /)).toBeNull();
    expect(screen.queryByRole("button", { name: /เกี่ยวข้องที่สุด/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "ไม่พบ “ตู้เย็นสองประตู”" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ล้างตัวกรอง" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ค้นหา “ตู้เย็น”" })).toBeTruthy();
    expect(container.querySelector(".rounded-\\[16px\\]")).toBeNull();
    expect(container.querySelector('[role="presentation"].bg-border')).not.toBeNull();
    expect(screen.getByRole("heading", { name: "ตู้เย็นในตึกอื่น" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "ดูทั้งหมด" })).toBeNull();
    // The desktop summary still counts the (zero) results.
    expect(screen.getByText("ตึกจำปี · ไม่เกิน ฿1,000 · 0 รายการ")).toBeTruthy();
  });

  it("shows search-unavailable as a message over the filtered listings, keeping the search heading", () => {
    render(
      <BrowseView
        meta={META}
        response={{ ...responseOf([ITEM]), source: "database" }}
        filters={{ q: "พัดลม", dorm: "champi", maxPrice: 1000 }}
        heading="ผลการค้นหา “พัดลม”"
        searchUnavailable
      />,
    );

    expect(screen.getByRole("heading", { name: "ค้นหา “พัดลม” ไม่ได้ชั่วคราว" })).toBeTruthy();
    expect(screen.getByText("ระบบค้นหาขัดข้อง ยังดูตามหมวดหมู่ ตึก และราคาได้ตามปกติ")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ลองใหม่" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "ดูโดยไม่ใช้คำค้น" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "ประกาศตามตัวกรองนี้" })).toBeTruthy();
    expect(screen.getAllByRole("heading", { name: "ผลการค้นหา “พัดลม”" }).length).toBeGreaterThan(0);
    expect(screen.getByText("ตึกจำปี · ไม่เกิน ฿1,000")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /ใหม่ล่าสุด|เกี่ยวข้องที่สุด/ })).toBeNull();
    expect(screen.getByRole("link", { name: /ตู้เย็นมินิ/ })).toBeTruthy();
  });

  it("while loading, keeps the real heading and sort button and only skeletons the count and cards", () => {
    render(
      <BrowseView
        meta={META}
        response={responseOf([])}
        filters={{ q: "พัดลม" }}
        heading="ผลการค้นหา “พัดลม”"
        loading
      />,
    );

    expect(screen.getAllByRole("heading", { name: "ผลการค้นหา “พัดลม”" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /เกี่ยวข้องที่สุด/ }).length).toBeGreaterThan(0);
    expect(screen.queryByText(/รายการ/)).toBeNull();
    expect(screen.queryByText(/ไม่พบ/)).toBeNull();
    expect(screen.getByRole("combobox", { name: "ค้นหาประกาศ" })).toHaveProperty("value", "พัดลม");
  });

  it("uses filter-scoped response.categoryCounts over global meta counts when filtering by dorm", () => {
    const metaWithCounts: MetaResponse = {
      ...META,
      categories: [
        { id: 1, slug: "books", nameTh: "หนังสือ", shortNameTh: "หนังสือ", nameEn: "Books" },
        { id: 2, slug: "appliances", nameTh: "เครื่องใช้ไฟฟ้า", shortNameTh: "เครื่องใช้ไฟฟ้า", nameEn: "Appliances" },
      ],
      liveTotalCount: 25,
      liveCategoryCounts: { "1": 15, "2": 10 },
    };

    const { rerender } = render(
      <BrowseView
        meta={metaWithCounts}
        response={{ ...responseOf([ITEM]), categoryCounts: { "2": 3 } }}
        filters={{ dorm: "champa" }}
        heading="ตึกจำปา"
      />,
    );

    const sidebar = within(screen.getByRole("complementary", { name: "ตัวกรองประกาศ" }));
    expect(sidebar.getByRole("link", { name: /ทั้งหมด/ }).textContent).toContain("3");
    expect(sidebar.getByRole("link", { name: /หนังสือ/ }).textContent).toContain("0");
    expect(sidebar.getByRole("link", { name: /เครื่องใช้ไฟฟ้า/ }).textContent).toContain("3");
    expect(sidebar.queryByText("25")).toBeNull();
    expect(sidebar.queryByText("15")).toBeNull();

    // Without non-category filters and without categoryCounts (cold outage), global meta counts still render.
    rerender(
      <BrowseView
        meta={metaWithCounts}
        response={responseOf([])}
        filters={{}}
        heading="ประกาศล่าสุด"
      />,
    );
    const homeSidebar = within(screen.getByRole("complementary", { name: "ตัวกรองประกาศ" }));
    expect(homeSidebar.getByRole("link", { name: /ทั้งหมด/ }).textContent).toContain("25");
    expect(homeSidebar.getByRole("link", { name: /หนังสือ/ }).textContent).toContain("15");
  });

  it("shows a helpful page-out-of-range message with back-to-first/last links when total > 0", () => {
    render(
      <BrowseView
        meta={META}
        response={{ items: [], page: 5, limit: 24, total: 30, source: "search" }}
        filters={{ q: "พัดลม", page: 5 }}
        heading="ผลการค้นหา “พัดลม”"
      />,
    );

    expect(screen.getByRole("heading", { name: "ไม่มีรายการในหน้า 5" })).toBeTruthy();
    expect(screen.getByText("มีผลลัพธ์ทั้งหมด 30 รายการ (สูงสุดหน้า 2)")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: /ไม่พบ/ })).toBeNull();
    expect(screen.getByRole("link", { name: "ไปหน้าแรก" }).getAttribute("href")).toBe(
      "/search?q=%E0%B8%9E%E0%B8%B1%E0%B8%94%E0%B8%A5%E0%B8%A1",
    );
    expect(screen.getByRole("link", { name: "ไปหน้าสุดท้าย (2)" }).getAttribute("href")).toBe(
      "/search?q=%E0%B8%9E%E0%B8%B1%E0%B8%94%E0%B8%A5%E0%B8%A1&page=2",
    );
  });
});
