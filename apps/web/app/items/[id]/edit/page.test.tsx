import type { Phase } from "@chula-marketplace/shared";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { redirectMock, notFoundMock, fetchMyItemMock, requireAuthMock, getSafeMetaMock } =
  vi.hoisted(() => ({
    redirectMock: vi.fn((url: string) => {
      throw new Error(`NEXT_REDIRECT:${url}`);
    }),
    notFoundMock: vi.fn(() => {
      throw new Error("NEXT_NOT_FOUND");
    }),
    fetchMyItemMock: vi.fn(),
    requireAuthMock: vi.fn(),
    getSafeMetaMock: vi.fn(),
  }));

vi.mock("next/navigation", () => ({
  redirect: redirectMock,
  notFound: notFoundMock,
  unstable_rethrow: (err: unknown) => {
    if (
      err instanceof Error &&
      (err.message.startsWith("NEXT_REDIRECT:") || err.message === "NEXT_NOT_FOUND")
    ) {
      throw err;
    }
  },
}));
vi.mock("@/components/layout/marketplace-shell", () => ({
  MarketplaceShell: ({ children }: { children: unknown }) => children,
}));
vi.mock("@/components/sell/listing-form", () => ({
  ListingForm: (props: Record<string, unknown>) => ({ type: "ListingForm", props }),
}));
vi.mock("@/lib/auth", () => ({
  requireAuth: requireAuthMock,
}));
vi.mock("@/lib/cached-data", () => ({
  getSafeMeta: getSafeMetaMock,
}));
vi.mock("@/lib/api-client", () => ({
  fetchMyItem: fetchMyItemMock,
  isApiError: () => false,
}));

import EditListingPage from "./page";

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

function invokeEditContent(id = ITEM_ID) {
  const pageTree = EditListingPage({
    params: Promise.resolve({ id }),
  } as Parameters<typeof EditListingPage>[0]) as ReactElement<{
    children: ReactElement<{
      children: ReactElement<{ params: Promise<{ id: string }> }>;
    }>;
  }>;
  const suspenseEl = pageTree.props.children;
  const contentEl = suspenseEl.props.children;
  const ContentComponent = contentEl.type as unknown as (props: {
    params: Promise<{ id: string }>;
  }) => Promise<ReactElement<{ mode: string; existingItem: { phase: Phase } }>>;
  return ContentComponent(contentEl.props);
}

describe("EditListingPage phase redirects", () => {
  beforeEach(() => {
    redirectMock.mockClear();
    notFoundMock.mockClear();
    fetchMyItemMock.mockReset();
    requireAuthMock.mockResolvedValue({
      token: "sess-1",
      me: { id: "user-1", profile: {}, quota: { live: 1, max: 5 } },
      client: {},
    });
    getSafeMetaMock.mockResolvedValue({
      categories: [],
      dormBuildings: [],
      predefinedTags: [],
    });
  });

  it.each<[Phase, string]>([
    ["UNDER_REVIEW", "/me/listings?tab=live"],
    ["GRACE", "/me/listings?tab=expired"],
    ["DUE_FOR_PURGE", "/me/listings?tab=expired"],
    ["ENDED", "/me/listings?tab=ended"],
  ])("redirects %s item to %s instead of always ?tab=expired", async (phase, expectedUrl) => {
    fetchMyItemMock.mockResolvedValueOnce({ id: ITEM_ID, phase });

    await expect(invokeEditContent()).rejects.toThrow(`NEXT_REDIRECT:${expectedUrl}`);
    expect(redirectMock).toHaveBeenCalledWith(expectedUrl);
  });

  it("renders edit ListingForm when the item is LIVE", async () => {
    fetchMyItemMock.mockResolvedValueOnce({ id: ITEM_ID, phase: "LIVE" });

    const result = await invokeEditContent();
    expect(redirectMock).not.toHaveBeenCalled();
    expect(result.props.mode).toBe("edit");
    expect(result.props.existingItem.phase).toBe("LIVE");
  });
});
