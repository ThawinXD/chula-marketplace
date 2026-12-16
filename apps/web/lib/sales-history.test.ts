import type { SaleRecord, SellerItem } from "@chula-marketplace/shared";
import { describe, expect, it } from "vitest";
import { splitEnded } from "./sales-history";

function ended(id: string, status: SellerItem["status"], endedAt: string, title = `item ${id}`): SellerItem {
  return {
    id,
    title,
    description: "",
    priceThb: 100,
    categoryId: 1,
    dormBuildingId: null,
    publishedAt: "2026-11-01T00:00:00.000Z",
    expiresAt: "2026-11-15T00:00:00.000Z",
    images: [],
    tags: [],
    seller: { name: "ณัฐ ส.", avatarUrl: null, isChulaVerified: true },
    status,
    phase: "ENDED",
    contactLinks: null,
    renewCount: 0,
    graceEndsAt: null,
    endedAt,
    removalReason: null,
  } as unknown as SellerItem;
}

const sale = (id: string, soldAt: string): SaleRecord => ({ id, title: `sale ${id}`, priceThb: 350, soldAt });

describe("splitEnded", () => {
  it("takes sold rows from the sales history and leaves SOLD listings out of the closed group", () => {
    const items = [
      ended("a", "SOLD", "2026-12-13T00:00:00.000Z"),
      ended("b", "REMOVED", "2026-12-10T00:00:00.000Z"),
      ended("c", "PURGED", "2026-12-01T00:00:00.000Z"),
    ];
    const sales = [sale("a", "2026-12-13T00:00:00.000Z"), sale("old", "2026-08-28T00:00:00.000Z")];

    const { sold, closed } = splitEnded(items, sales);

    expect(sold).toEqual(sales);
    expect(closed.map((i) => i.id)).toEqual(["b", "c"]);
  });

  it("shows nothing as sold when the seller deleted every history entry", () => {
    const { sold, closed } = splitEnded([ended("a", "SOLD", "2026-12-13T00:00:00.000Z")], []);
    expect(sold).toEqual([]);
    expect(closed).toEqual([]);
  });

  it("falls back to the SOLD listings still in the database when the history couldn't be loaded", () => {
    const items = [
      ended("a", "SOLD", "2026-12-01T00:00:00.000Z", "เก่ากว่า"),
      ended("b", "SOLD", "2026-12-13T00:00:00.000Z", "ใหม่กว่า"),
      ended("c", "REMOVED", "2026-12-10T00:00:00.000Z"),
    ];

    const { sold, closed } = splitEnded(items, null);

    expect(sold).toEqual([
      { id: "b", title: "ใหม่กว่า", priceThb: 100, soldAt: "2026-12-13T00:00:00.000Z" },
      { id: "a", title: "เก่ากว่า", priceThb: 100, soldAt: "2026-12-01T00:00:00.000Z" },
    ]);
    expect(closed.map((i) => i.id)).toEqual(["c"]);
  });
});
