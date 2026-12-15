import { beforeEach, describe, expect, it, vi } from "vitest";

const cache = vi.hoisted(() => ({ updateTag: vi.fn(), revalidateTag: vi.fn() }));
const api = vi.hoisted(() => ({
  postPublishItem: vi.fn(),
  patchEditItem: vi.fn(),
  postRenewItem: vi.fn(),
  postEndItem: vi.fn(),
}));

vi.mock("next/cache", () => cache);
vi.mock("next/headers", () => ({ cookies: vi.fn() }));
vi.mock("@/lib/auth", () => ({
  getSessionToken: vi.fn(async () => "session-token"),
  getRequestClientContext: vi.fn(async () => ({ ip: null, ua: null, country: null })),
}));
vi.mock("@/lib/cookies", () => ({ clearSessionCookies: vi.fn() }));
vi.mock("@/lib/api-client", () => ({
  ...api,
  isApiError: () => false,
  postUploadSlots: vi.fn(),
  deleteUpload: vi.fn(),
}));

const { publishListingAction } = await import("@/app/sell/actions");
const { editListingAction } = await import("@/app/items/[id]/edit/actions");
const { renewListingAction, endListingAction } = await import("@/app/me/listings/actions");

const ITEM_ID = "0b0c7a52-5d0e-4a8e-9f3b-2f6d1c9e8a41";
const UPLOAD_ID = "6a1f2e3d-4c5b-4a69-8877-665544332211";

// The seller's own change must show on the cached browse pages (`/`, `/c/[slug]`) at their next
// visit. `revalidateTag(tag, "max")` serves the old list once more, and the browser then keeps
// that old list for the page's whole client stale time.
function expectBrowseExpiredNow() {
  expect(cache.updateTag).toHaveBeenCalledWith("browse");
  expect(cache.revalidateTag).not.toHaveBeenCalledWith("browse", expect.anything());
}

describe("seller actions expire the browse cache at once", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("publish", async () => {
    api.postPublishItem.mockResolvedValue({ id: ITEM_ID });
    const res = await publishListingAction({
      title: "พัดลมตั้งโต๊ะ",
      description: "",
      priceThb: 150,
      categoryId: 1,
      dormBuildingId: null,
      tags: [],
      contactLinks: { line: "seller_line" },
      uploadIds: [UPLOAD_ID],
      contactVisibilityAck: true,
    });
    expect(res.ok).toBe(true);
    expect(cache.updateTag).toHaveBeenCalledWith(`item:${ITEM_ID}`);
    expectBrowseExpiredNow();
  });

  it("edit", async () => {
    api.patchEditItem.mockResolvedValue({ id: ITEM_ID });
    const res = await editListingAction(ITEM_ID, { priceThb: 120 });
    expect(res.ok).toBe(true);
    expect(cache.updateTag).toHaveBeenCalledWith(`item:${ITEM_ID}`);
    expectBrowseExpiredNow();
  });

  it("renew", async () => {
    api.postRenewItem.mockResolvedValue({ expiresAt: "2026-12-29T00:00:00.000Z" });
    const res = await renewListingAction(ITEM_ID);
    expect(res.ok).toBe(true);
    expectBrowseExpiredNow();
  });

  it("end", async () => {
    api.postEndItem.mockResolvedValue(undefined);
    const res = await endListingAction(ITEM_ID, "SOLD");
    expect(res.ok).toBe(true);
    expectBrowseExpiredNow();
  });

  it("leaves the cache alone when the API refuses the change", async () => {
    api.postRenewItem.mockRejectedValue(new Error("offline"));
    const res = await renewListingAction(ITEM_ID);
    expect(res.ok).toBe(false);
    expect(cache.updateTag).not.toHaveBeenCalled();
    expect(cache.revalidateTag).not.toHaveBeenCalled();
  });
});
