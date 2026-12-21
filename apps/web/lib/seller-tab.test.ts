import { describe, expect, it } from "vitest";
import { myListingsHrefForPhase, sellerTabForPhase } from "./seller-tab";

describe("sellerTabForPhase", () => {
  it("maps each listing phase to its matching My Listings tab", () => {
    expect(sellerTabForPhase("LIVE")).toBe("live");
    expect(sellerTabForPhase("UNDER_REVIEW")).toBe("live");
    expect(sellerTabForPhase("GRACE")).toBe("expired");
    expect(sellerTabForPhase("DUE_FOR_PURGE")).toBe("expired");
    expect(sellerTabForPhase("ENDED")).toBe("ended");
  });

  it("builds /me/listings?tab=... URLs for each non-live phase", () => {
    expect(myListingsHrefForPhase("UNDER_REVIEW")).toBe("/me/listings?tab=live");
    expect(myListingsHrefForPhase("GRACE")).toBe("/me/listings?tab=expired");
    expect(myListingsHrefForPhase("DUE_FOR_PURGE")).toBe("/me/listings?tab=expired");
    expect(myListingsHrefForPhase("ENDED")).toBe("/me/listings?tab=ended");
  });
});
