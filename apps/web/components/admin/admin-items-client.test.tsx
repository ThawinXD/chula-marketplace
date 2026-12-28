import { LIMITS, RUNTIME_LIMIT_DEFAULTS, type AdminItemSummary, type MetaResponse } from "@chula-marketplace/shared";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { adminErrorCopy } from "@/lib/copy/admin";
import { AdminItemsClient } from "./admin-items-client";

const { queryItemsMock, fetchDetailMock, refreshMock, pushMock } = vi.hoisted(() => ({
  queryItemsMock: vi.fn<(q: unknown) => Promise<unknown>>(),
  fetchDetailMock: vi.fn<(id: string) => Promise<unknown>>(),
  refreshMock: vi.fn(),
  pushMock: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, refresh: refreshMock }),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/components/ui/listing-image", () => ({
  ListingImage: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));
vi.mock("@/app/admin/actions", () => ({
  queryAdminItemsAction: (q: unknown) => queryItemsMock(q),
  fetchAdminItemDetailAction: (id: string) => fetchDetailMock(id),
  fetchAdminUserDetailAction: vi.fn(async () => ({ ok: false, code: "NOT_FOUND" })),
  removeAdminItemAction: vi.fn(),
  restoreAdminItemAction: vi.fn(),
  setAdminLegalHoldAction: vi.fn(),
}));

const meta: MetaResponse = {
  categories: [{ id: 1, slug: "cat1", nameTh: "ทั่วไป", shortNameTh: "ทั่วไป", nameEn: "General" }],
  dormBuildings: [],
  predefinedTags: [],
  limits: { ...LIMITS, ...RUNTIME_LIMIT_DEFAULTS },
  policyVersions: { tos: "2026-12", privacy: "2026-12" },
};

function makeItem(id: string, title: string, phase: AdminItemSummary["phase"] = "LIVE"): AdminItemSummary {
  return {
    id,
    title,
    priceThb: 300,
    categoryId: 1,
    dormBuildingId: null,
    coverImageBaseUrl: "",
    publishedAt: "2026-12-10T00:00:00.000Z",
    expiresAt: "2026-12-24T00:00:00.000Z",
    createdAt: "2026-12-10T00:00:00.000Z",
    sellerId: "99999999-9999-4999-8999-999999999999",
    sellerName: "ผู้ขาย",
    status: phase === "UNDER_REVIEW" ? "UNDER_REVIEW" : phase === "ENDED" ? "REMOVED" : "ACTIVE",
    phase,
    openReportCount: 0,
    legalHold: false,
    legalHoldReason: null,
    legalHoldSince: null,
    endedAt: null,
    removalReason: null,
  };
}

describe("AdminItemsClient concurrency and query-param navigation", () => {
  beforeEach(() => {
    queryItemsMock.mockReset();
    fetchDetailMock.mockReset();
    fetchDetailMock.mockResolvedValue({ ok: false, code: "NOT_FOUND" });
    refreshMock.mockReset();
    pushMock.mockReset();
    window.history.replaceState(null, "", "/");
  });

  afterEach(cleanup);

  it("drops stale out-of-order query results when filter chips are clicked rapidly", async () => {
    let resolveFirst!: (val: unknown) => void;
    let resolveSecond!: (val: unknown) => void;

    queryItemsMock
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockReturnValueOnce(new Promise((r) => (resolveSecond = r)));

    const initial = makeItem("11111111-1111-4111-8111-111111111111", "ประกาศตั้งต้น");
    render(
      <AdminItemsClient
        initialItems={[initial]}
        initialDetail={null}
        initialQuery={{ q: "" }}
        meta={meta}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "แสดงอยู่" }));
    fireEvent.click(screen.getByRole("button", { name: "รอตรวจ" }));

    const underReviewItem = makeItem(
      "22222222-2222-4222-8222-222222222222",
      "ประกาศรอตรวจล่าสุด",
      "UNDER_REVIEW",
    );
    await act(async () => {
      resolveSecond({ ok: true, data: { items: [underReviewItem] } });
    });
    expect(screen.getAllByText("ประกาศรอตรวจล่าสุด").length).toBeGreaterThanOrEqual(1);

    const staleLiveItem = makeItem("33333333-3333-4333-8333-333333333333", "ประกาศเก่าค้าง");
    await act(async () => {
      resolveFirst({ ok: true, data: { items: [staleLiveItem] } });
    });

    expect(screen.queryByText("ประกาศเก่าค้าง")).toBeNull();
    expect(screen.getAllByText("ประกาศรอตรวจล่าสุด").length).toBeGreaterThanOrEqual(1);
  });

  it("syncs search input, filter chips, list, and selection when route query props change", () => {
    const itemA = makeItem("11111111-1111-4111-8111-111111111111", "สินค้า A");
    const itemB = makeItem("22222222-2222-4222-8222-222222222222", "สินค้า B", "ENDED");

    const { rerender } = render(
      <AdminItemsClient
        initialItems={[itemA]}
        initialDetail={null}
        initialSelectedId={itemA.id}
        initialQuery={{ q: itemA.id, phase: "LIVE" }}
        meta={meta}
      />,
    );

    expect((screen.getByPlaceholderText("ค้นหาชื่อประกาศหรือรหัสประกาศ") as HTMLInputElement).value).toBe(
      itemA.id,
    );
    expect(screen.getAllByText("สินค้า A").length).toBeGreaterThanOrEqual(1);

    rerender(
      <AdminItemsClient
        initialItems={[itemB]}
        initialDetail={null}
        initialSelectedId={itemB.id}
        initialQuery={{ q: "", phase: "ENDED" }}
        meta={meta}
      />,
    );

    expect((screen.getByPlaceholderText("ค้นหาชื่อประกาศหรือรหัสประกาศ") as HTMLInputElement).value).toBe("");
    expect(screen.getByRole("button", { name: "สิ้นสุด" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByText("สินค้า A")).toBeNull();
    expect(screen.getAllByText("สินค้า B").length).toBeGreaterThanOrEqual(1);
  });

  it("clears loadingDetail and surfaces offline banner when admin query or detail actions reject", async () => {
    const itemA = makeItem("11111111-1111-4111-8111-111111111111", "สินค้า A");
    const itemB = makeItem("22222222-2222-4222-8222-222222222222", "สินค้า B");
    fetchDetailMock.mockRejectedValueOnce(new Error("RPC failed"));
    queryItemsMock.mockRejectedValueOnce(new Error("RPC failed"));

    render(
      <AdminItemsClient
        initialItems={[itemA, itemB]}
        initialDetail={null}
        initialSelectedId={itemA.id}
        initialQuery={{ q: "" }}
        meta={meta}
      />,
    );

    fireEvent.click(screen.getAllByText("สินค้า B")[0]!);
    await waitFor(() => {
      expect(screen.queryByText("กำลังโหลดรายละเอียด…")).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: "แสดงอยู่" }));
    expect(await screen.findByText(adminErrorCopy("OFFLINE"))).toBeTruthy();
  });
});
