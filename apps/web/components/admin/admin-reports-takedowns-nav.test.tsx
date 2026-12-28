import {
  LIMITS,
  RUNTIME_LIMIT_DEFAULTS,
  type AdminOpenReportGroup,
  type MetaResponse,
  type TakedownRequestItem,
} from "@chula-marketplace/shared";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminReportsClient } from "./admin-reports-client";
import { AdminTakedownsClient } from "./admin-takedowns-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));
vi.mock("@/components/ui/listing-image", () => ({
  ListingImage: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));
vi.mock("@/app/admin/actions", () => ({
  banAdminUserAction: vi.fn(),
  createAdminTakedownAction: vi.fn(),
  decideAdminTakedownAction: vi.fn(),
  fetchAdminItemDetailAction: vi.fn(async () => ({ ok: false, code: "NOT_FOUND" })),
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

function makeOpenGroup(itemId: string, title: string): AdminOpenReportGroup {
  return {
    itemId,
    title,
    priceThb: 300,
    coverImageBaseUrl: "",
    sellerId: "99999999-9999-4999-8999-999999999999",
    sellerName: "ผู้ขาย",
    status: "ACTIVE",
    phase: "LIVE",
    legalHold: false,
    openReportCount: 1,
    eligibleReportCount: 1,
    suggestedReason: "SCAM",
    reports: [
      {
        id: `rep-${itemId}`,
        reason: "SCAM",
        details: `รายละเอียดสำหรับ ${title}`,
        countsTowardAutoHide: true,
        status: "OPEN",
        reporterVerified: true,
        reporterAccountAgeDays: 30,
        resolvedBy: null,
        resolvedAt: null,
        createdAt: "2026-12-10T00:00:00.000Z",
      },
    ],
  };
}

describe("Admin reports & takedowns query-param navigation sync", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(cleanup);

  it("updates AdminReportsClient active item when initialItemId changes across route navigation", () => {
    const ITEM_1 = "11111111-1111-4111-8111-111111111111";
    const ITEM_2 = "22222222-2222-4222-8222-222222222222";
    const groups = [makeOpenGroup(ITEM_1, "สินค้าชิ้นแรก"), makeOpenGroup(ITEM_2, "สินค้าชิ้นสอง")];

    const { rerender } = render(
      <AdminReportsClient
        activeTab="OPEN"
        openGroups={groups}
        decidedReports={[]}
        meta={meta}
        initialItemId={ITEM_1}
        nowIso="2026-12-15T00:00:00.000Z"
      />,
    );

    expect(screen.getByText("รายละเอียดสำหรับ สินค้าชิ้นแรก")).toBeTruthy();

    rerender(
      <AdminReportsClient
        activeTab="OPEN"
        openGroups={groups}
        decidedReports={[]}
        meta={meta}
        initialItemId={ITEM_2}
        nowIso="2026-12-15T00:00:00.000Z"
      />,
    );

    expect(screen.getByText("รายละเอียดสำหรับ สินค้าชิ้นสอง")).toBeTruthy();
  });

  it("opens and updates RecordTakedownDialog in AdminTakedownsClient when initialRecordItemId changes", () => {
    const ITEM_1 = "11111111-1111-4111-8111-111111111111";
    const ITEM_2 = "22222222-2222-4222-8222-222222222222";
    const existing: TakedownRequestItem[] = [];

    const { rerender } = render(
      <AdminTakedownsClient
        activeTab="PENDING"
        takedowns={existing}
        pendingCount={0}
        meta={meta}
        nowIso="2026-12-15T00:00:00.000Z"
      />,
    );
    expect(screen.queryByRole("dialog", { name: "บันทึกคำขอลบเนื้อหา" })).toBeNull();

    rerender(
      <AdminTakedownsClient
        activeTab="PENDING"
        takedowns={existing}
        pendingCount={0}
        meta={meta}
        initialRecordItemId={ITEM_1}
        nowIso="2026-12-15T00:00:00.000Z"
      />,
    );
    expect(
      (screen.getByLabelText("ลิงก์หรือรหัสประกาศ") as HTMLInputElement).value,
    ).toBe(ITEM_1);

    rerender(
      <AdminTakedownsClient
        activeTab="PENDING"
        takedowns={existing}
        pendingCount={0}
        meta={meta}
        initialRecordItemId={ITEM_2}
        nowIso="2026-12-15T00:00:00.000Z"
      />,
    );
    expect(
      (screen.getByLabelText("ลิงก์หรือรหัสประกาศ") as HTMLInputElement).value,
    ).toBe(ITEM_2);
  });
});
