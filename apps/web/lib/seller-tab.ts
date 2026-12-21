import type { Phase, SellerTab } from "@chula-marketplace/shared";

/** Maps a listing's current phase to the tab where the seller sees it on /me/listings. */
export function sellerTabForPhase(phase: Phase): SellerTab {
  switch (phase) {
    case "LIVE":
    case "UNDER_REVIEW":
      return "live";
    case "GRACE":
    case "DUE_FOR_PURGE":
      return "expired";
    case "ENDED":
      return "ended";
  }
}

export function myListingsHrefForPhase(phase: Phase): string {
  return `/me/listings?tab=${sellerTabForPhase(phase)}`;
}
