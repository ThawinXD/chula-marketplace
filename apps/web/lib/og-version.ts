import "server-only";
import { createHash } from "node:crypto";

/**
 * Deterministic 8-hex version token for a listing's link-preview card.
 * Changes only when what the card shows changes: title, price, category, dorm,
 * or the cover photo (its base URL, which contains the image ID, or "" when the
 * card shows no photo), so apps that cache previews fetch the new card.
 */
export function computeOgCardVersion(input: {
  title: string;
  priceThb: number;
  categoryName: string;
  dormName: string;
  coverImage: string;
}): string {
  const payload = JSON.stringify([
    input.title,
    input.priceThb,
    input.categoryName,
    input.dormName,
    input.coverImage,
  ]);
  return createHash("sha256").update(payload, "utf8").digest("hex").slice(0, 8);
}
