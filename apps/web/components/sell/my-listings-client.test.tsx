import type { SellerItem } from "@chula-marketplace/shared";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MyListingsClient } from "./my-listings-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({ mode: "normal", isOffline: false, announcement: null }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/app/me/listings/actions", () => ({
  endListingAction: vi.fn(),
  renewListingAction: vi.fn(),
  deleteSaleAction: vi.fn(),
}));

const NOW = "2026-12-16T00:00:00.000Z";
const hoursFromNow = (h: number) => new Date(Date.parse(NOW) + h * 3_600_000).toISOString();

function item(overrides: Partial<SellerItem>): SellerItem {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    title: "พัดลมตั้งโต๊ะ",
    priceThb: 350,
    categoryId: 1,
    dormBuildingId: null,
    coverImageBaseUrl: "http://img.localhost/items/x/y",
    sellerVerified: true,
    publishedAt: hoursFromNow(-24),
    description: "",
    tags: [],
    expiresAt: hoursFromNow(13 * 24),
    images: [],
    sellerName: null,
    sellerAvatarUrl: null,
    status: "ACTIVE",
    phase: "LIVE",
    contactLinks: null,
    renewCount: 0,
    graceEndsAt: null,
    endedAt: null,
    removalReason: null,
    ...overrides,
  };
}

function card(title: string): HTMLElement {
  return screen.getByText(title).closest("article")!;
}

describe("MyListingsClient listing cards", () => {
  afterEach(cleanup);

  it("says when a live listing expires without a doubled เหลือ", () => {
    render(
      <MyListingsClient activeTab="live" items={[item({})]} quota={{ live: 1, max: 5 }} nowIso={NOW} />,
    );
    const text = card("พัดลมตั้งโต๊ะ").textContent ?? "";
    expect(text).toContain("หมดอายุใน 13 วัน");
    expect(text).not.toContain("เหลือ");
  });

  it("gives a listing under review an explanation and only a delete action", () => {
    render(
      <MyListingsClient
        activeTab="live"
        items={[item({ phase: "UNDER_REVIEW", status: "UNDER_REVIEW" })]}
        quota={{ live: 0, max: 5 }}
        nowIso={NOW}
      />,
    );
    const article = card("พัดลมตั้งโต๊ะ");
    expect(within(article).getByText("มีผู้รายงานประกาศนี้ ผู้ดูแลกำลังตรวจสอบ")).toBeTruthy();
    const buttons = within(article).getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual(["ลบประกาศ"]);
    expect(within(article).queryByRole("link", { name: /แก้ไข/ })).toBeNull();
  });

  it("shows a grace countdown with days and hours", () => {
    render(
      <MyListingsClient
        activeTab="expired"
        items={[item({ phase: "GRACE", expiresAt: hoursFromNow(-19), graceEndsAt: hoursFromNow(53) })]}
        quota={{ live: 0, max: 5 }}
        nowIso={NOW}
      />,
    );
    expect(card("พัดลมตั้งโต๊ะ").textContent).toContain("รูปจะถูกลบใน 2 วัน 5 ชม.");
  });

  it("marks a listing past its renewal window as deleting photos, with no actions", () => {
    render(
      <MyListingsClient
        activeTab="expired"
        items={[item({ phase: "DUE_FOR_PURGE", expiresAt: hoursFromNow(-80), graceEndsAt: hoursFromNow(-8) })]}
        quota={{ live: 0, max: 5 }}
        nowIso={NOW}
      />,
    );
    const article = card("พัดลมตั้งโต๊ะ");
    expect(within(article).getByText("กำลังลบรูปภาพ")).toBeTruthy();
    expect(within(article).getByText("เลยเวลาต่ออายุแล้ว ลงประกาศใหม่ได้ทุกเมื่อ")).toBeTruthy();
    expect(within(article).queryByText("ปิดแล้ว")).toBeNull();
    expect(within(article).queryAllByRole("button")).toHaveLength(0);
  });
});
