import type { SellerItem } from "@chula-marketplace/shared";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { endListingAction, renewListingAction } from "@/app/me/listings/actions";
import { myListingsErrorCopy } from "@/lib/copy/errors";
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

  it("gives a listing under review an explanation and no actions", () => {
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
    expect(within(article).getByText("ซ่อนเพื่อรอตรวจสอบ")).toBeTruthy();
    // The API refuses selling and deleting while a report is under review.
    expect(within(article).queryAllByRole("button")).toHaveLength(0);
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
    // Mobile says both halves together; desktop puts the second in the actions column.
    expect(article.textContent).toContain("เลยเวลาต่ออายุแล้ว ลงประกาศใหม่ได้ทุกเมื่อ");
    expect(within(article).queryByText("หมดอายุ")).toBeNull();
    expect(within(article).queryByText("ปิดแล้ว")).toBeNull();
    expect(within(article).queryAllByRole("button")).toHaveLength(0);
  });

  it("gives a live listing edit, sold and delete actions, without a badge date", () => {
    render(
      <MyListingsClient activeTab="live" items={[item({})]} quota={{ live: 1, max: 5 }} nowIso={NOW} />,
    );
    const article = card("พัดลมตั้งโต๊ะ");
    expect(within(article).getByRole("link", { name: "แก้ไข" }).getAttribute("href")).toBe(
      "/items/11111111-1111-4111-8111-111111111111/edit",
    );
    expect(within(article).getAllByRole("button").map((b) => b.textContent)).toEqual([
      "ขายแล้ว",
      "ลบ",
    ]);
    expect(article.textContent).not.toContain("แสดงถึง");
  });

  it("offers renew and sold on an expired listing, with the notice above", () => {
    render(
      <MyListingsClient
        activeTab="expired"
        items={[item({ phase: "GRACE", expiresAt: hoursFromNow(-19), graceEndsAt: hoursFromNow(53) })]}
        quota={{ live: 2, max: 5 }}
        nowIso={NOW}
      />,
    );
    const article = card("พัดลมตั้งโต๊ะ");
    const buttons = within(article).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["ต่ออายุ 14 วัน", "ขายแล้ว"]);
    expect(buttons.every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
    expect(
      screen.getByText(
        "ประกาศที่หมดอายุจะไม่แสดงต่อผู้อื่น ต่ออายุภายใน 3 วัน มิฉะนั้นรูปภาพจะถูกลบถาวร",
      ),
    ).toBeTruthy();
  });

  it("disables renew at the limit and says why", () => {
    render(
      <MyListingsClient
        activeTab="expired"
        items={[item({ phase: "GRACE", expiresAt: hoursFromNow(-19), graceEndsAt: hoursFromNow(53) })]}
        quota={{ live: 5, max: 5 }}
        nowIso={NOW}
      />,
    );
    const article = card("พัดลมตั้งโต๊ะ");
    const renew = within(article).getByRole("button", { name: "ต่ออายุ 14 วัน" }) as HTMLButtonElement;
    expect(renew.disabled).toBe(true);
    expect(within(article).getByText("ปิดประกาศที่ขายแล้วก่อน จึงต่ออายุได้")).toBeTruthy();
  });

  it("shows a closed listing's admin reason and how long ago others ended", () => {
    render(
      <MyListingsClient
        activeTab="ended"
        items={[
          item({ id: "a", title: "ราวตากผ้า", phase: "ENDED", status: "REMOVED", endedAt: hoursFromNow(-24 * 8) }),
          item({
            id: "b",
            title: "โคมไฟ",
            phase: "ENDED",
            status: "REMOVED_BY_ADMIN",
            removalReason: "FAKE_CONTACT",
            endedAt: hoursFromNow(-24),
          }),
        ]}
        sales={[]}
        quota={{ live: 0, max: 5 }}
        nowIso={NOW}
      />,
    );
    expect(card("ราวตากผ้า").textContent).toContain("1 สัปดาห์ที่แล้ว");
    expect(card("ราวตากผ้า").textContent).toContain("คุณลบประกาศนี้");
    expect(card("โคมไฟ").textContent).toContain("เหตุผล: ช่องทางติดต่อไม่ถูกต้อง");
    expect(card("โคมไฟ").textContent).toContain("ลบโดยผู้ดูแล");
    expect(card("โคมไฟ").textContent).toContain("1 วันที่แล้ว");
  });

  it("heads the sold table's bin column and gives closed listings a date column instead", () => {
    render(
      <MyListingsClient
        activeTab="ended"
        items={[item({ phase: "ENDED", status: "REMOVED", endedAt: hoursFromNow(-2) })]}
        sales={[{ id: "22222222-2222-4222-8222-222222222222", title: "ตู้เย็น", priceThb: 900, soldAt: NOW }]}
        quota={{ live: 0, max: 5 }}
        nowIso={NOW}
      />,
    );
    const sold = screen.getByRole("region", { name: "ขายแล้ว (1)" });
    expect(within(sold).getByText("จัดการ")).toBeTruthy();
    expect(screen.getAllByText("จัดการ")).toHaveLength(1);
    expect(screen.getByText("วันที่ปิด")).toBeTruthy();
    expect(within(card("พัดลมตั้งโต๊ะ")).getByText("วันนี้")).toBeTruthy();
  });

  it("keeps the actions heading on the other tabs", () => {
    render(<MyListingsClient activeTab="live" items={[item({})]} quota={{ live: 1, max: 5 }} nowIso={NOW} />);
    expect(screen.getByText("จัดการ")).toBeTruthy();
    expect(screen.queryByText("วันที่ปิด")).toBeNull();
  });
});

describe("MyListingsClient quota", () => {
  beforeEach(() => {
    vi.mocked(renewListingAction).mockReset();
    vi.mocked(endListingAction).mockReset();
  });

  afterEach(cleanup);

  function quotaText(): string {
    return screen.getByRole("region", { name: "จำนวนประกาศที่แสดงอยู่" }).textContent ?? "";
  }

  it("shows the count and how many more can be listed", () => {
    render(
      <MyListingsClient activeTab="live" items={[item({})]} quota={{ live: 3, max: 5 }} nowIso={NOW} />,
    );
    expect(quotaText()).toContain("ประกาศที่แสดงอยู่");
    expect(quotaText()).toContain("3 / 5");
    expect(quotaText()).toContain("ลงขายเพิ่มได้อีก 2 รายการ");
  });

  it("explains a lowered limit with a banner that uses the current maximum", () => {
    render(
      <MyListingsClient activeTab="expired" items={[]} quota={{ live: 5, max: 3 }} nowIso={NOW} />,
    );
    expect(quotaText()).toContain("5 / 3");
    expect(quotaText()).toContain("ลงใหม่หรือต่ออายุได้เมื่อเหลือน้อยกว่า 3 รายการ");
    expect(
      screen.getByText(/ตอนนี้ลงประกาศพร้อมกันได้ไม่เกิน 3 รายการ/).textContent,
    ).toContain("ประกาศที่แสดงอยู่ยังแสดงต่อจนหมดอายุหรือคุณปิดเอง");
  });

  it("welcomes a new seller with the empty state", () => {
    render(<MyListingsClient activeTab="live" items={[]} quota={{ live: 0, max: 5 }} nowIso={NOW} />);
    expect(quotaText()).toContain("ลงขายได้อีก 5 รายการ");
    expect(screen.getByText("ยังไม่มีประกาศ")).toBeTruthy();
    expect(screen.getByRole("link", { name: "ลงขายชิ้นแรก" }).getAttribute("href")).toBe("/sell");
  });

  it("clears busy state, closes dialog, and surfaces offline copy if renew/end actions reject", async () => {
    vi.mocked(renewListingAction).mockRejectedValueOnce(new Error("RPC failure"));
    vi.mocked(endListingAction).mockRejectedValueOnce(new Error("RPC failure"));

    render(
      <MyListingsClient
        activeTab="expired"
        items={[item({ phase: "GRACE", expiresAt: hoursFromNow(-19), graceEndsAt: hoursFromNow(53) })]}
        quota={{ live: 0, max: 5 }}
        nowIso={NOW}
      />,
    );

    const article = card("พัดลมตั้งโต๊ะ");
    const renewBtn = within(article).getByRole("button", { name: "ต่ออายุ 14 วัน" }) as HTMLButtonElement;
    fireEvent.click(renewBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        myListingsErrorCopy("OFFLINE", { action: "renew" }),
      );
    });
    expect(renewBtn.disabled).toBe(false);

    fireEvent.click(within(article).getByRole("button", { name: "ขายแล้ว" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "ยืนยัน ขายแล้ว" }));

    await waitFor(() => {
      expect(screen.queryByRole("alertdialog")).toBeNull();
      expect(screen.getByRole("alert").textContent).toContain(
        myListingsErrorCopy("OFFLINE", { action: "end" }),
      );
    });
  });
});
