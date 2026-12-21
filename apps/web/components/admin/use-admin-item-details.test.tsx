import type { AdminItemDetail } from "@chula-marketplace/shared";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAdminItemDetails } from "./use-admin-item-details";

const { fetchDetailMock } = vi.hoisted(() => ({
  fetchDetailMock: vi.fn<(id: string) => Promise<unknown>>(),
}));

vi.mock("@/app/admin/actions", () => ({
  fetchAdminItemDetailAction: (id: string) => fetchDetailMock(id),
}));

const ITEM_ID = "11111111-1111-4111-8111-111111111111";

function detailFixture(title: string): AdminItemDetail {
  return {
    id: ITEM_ID,
    title,
    description: "",
    priceThb: 200,
    categoryId: 1,
    dormBuildingId: null,
    coverImageBaseUrl: "",
    publishedAt: "2026-12-10T00:00:00.000Z",
    expiresAt: "2026-12-24T00:00:00.000Z",
    createdAt: "2026-12-10T00:00:00.000Z",
    tags: [],
    images: [],
    renewCount: 0,
    sellerName: "ผู้ขาย",
    sellerId: "22222222-2222-4222-8222-222222222222",
    status: "ACTIVE",
    phase: "LIVE",
    openReportCount: 0,
    legalHold: false,
    legalHoldReason: null,
    legalHoldSince: null,
    endedAt: null,
    removalReason: null,
    contactLinks: null,
    reports: [],
  };
}

function Harness({ ids }: { ids: string[] }) {
  const store = useAdminItemDetails(ids);
  const current = store.get(ITEM_ID);
  return (
    <div>
      <span data-testid="title">{current?.title ?? "empty"}</span>
      <button type="button" onClick={() => store.invalidate(ITEM_ID)}>
        invalidate
      </button>
    </div>
  );
}

describe("useAdminItemDetails race safety", () => {
  beforeEach(() => {
    fetchDetailMock.mockReset();
  });

  afterEach(cleanup);

  it("ignores stale in-flight response after invalidate() and fetches fresh data", async () => {
    let resolveFirst!: (val: unknown) => void;
    let resolveSecond!: (val: unknown) => void;

    fetchDetailMock
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockReturnValueOnce(new Promise((r) => (resolveSecond = r)));

    render(<Harness ids={[ITEM_ID]} />);
    expect(fetchDetailMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      screen.getByRole("button", { name: "invalidate" }).click();
    });
    expect(fetchDetailMock).toHaveBeenCalledTimes(2);

    await act(async () => {
      resolveFirst({ ok: true, data: detailFixture("Old stale title") });
    });
    expect(screen.getByTestId("title").textContent).toBe("empty");

    await act(async () => {
      resolveSecond({ ok: true, data: detailFixture("Fresh post-mutation title") });
    });
    expect(screen.getByTestId("title").textContent).toBe("Fresh post-mutation title");
  });
});
