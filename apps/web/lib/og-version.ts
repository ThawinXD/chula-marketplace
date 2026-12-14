import "server-only";
import { createHash } from "node:crypto";

/**
 * Deterministic 8-hex version token for a listing's link-preview card.
 * Changes only when fields rendered on the card (title, price, category, dorm) change.
 */
export function computeOgCardVersion(input: {
  title: string;
  priceThb: number;
  categoryName: string;
  dormName: string;
}): string {
  const payload = JSON.stringify([
    input.title,
    input.priceThb,
    input.categoryName,
    input.dormName,
  ]);
  return createHash("sha256").update(payload, "utf8").digest("hex").slice(0, 8);
}
