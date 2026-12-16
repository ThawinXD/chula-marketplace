import type { SaleRecord, SellerItem } from "@chula-marketplace/shared";

export interface EndedGroups {
  /** "ขายแล้ว": title, price and sold date only, newest first. */
  sold: SaleRecord[];
  /** "ปิดแล้ว": removed, expired and admin-removed listings, kept 90 days. */
  closed: SellerItem[];
}

/**
 * Splits the Ended tab into the seller's sales history and the other ended listings.
 *
 * Sold rows come from `GET /me/sales`, which outlives the listing rows (deleted 90 days after they
 * end). SOLD listings from `GET /me/items` are left out of the closed group, because the sales row
 * stands for them; once the seller deletes that entry, the sale is gone from the page too. If the
 * history couldn't be loaded (`null`), the SOLD listings still in the database stand in for it.
 */
export function splitEnded(items: SellerItem[], sales: SaleRecord[] | null): EndedGroups {
  const closed = items.filter((item) => item.status !== "SOLD");
  if (sales) {
    return { sold: sales, closed };
  }
  const sold = items
    .filter((item) => item.status === "SOLD")
    .map((item) => ({
      id: item.id,
      title: item.title,
      priceThb: item.priceThb,
      soldAt: item.endedAt ?? item.publishedAt,
    }))
    .sort((a, b) => b.soldAt.localeCompare(a.soldAt));
  return { sold, closed };
}
