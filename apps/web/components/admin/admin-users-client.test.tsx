import type { AdminUser } from "@chula-marketplace/shared";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminUsersClient } from "./admin-users-client";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock("@/app/admin/actions", () => ({
  banAdminUserAction: vi.fn(),
  fetchAdminUserDetailAction: vi.fn(async () => ({ ok: false, code: "NOT_FOUND" })),
  queryAdminUsersAction: vi.fn(async () => ({ ok: true, data: { users: [] } })),
  resetAdminUserProfileAction: vi.fn(),
}));

function makeAdminUser(overrides: Partial<AdminUser>): AdminUser {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    name: "สมชาย ทด.",
    googleShortName: "สมชาย ทด.",
    role: "USER",
    status: "ACTIVE",
    isChulaVerified: true,
    createdAt: "2026-12-01T00:00:00.000Z",
    lastActiveAt: "2026-12-15T00:00:00.000Z",
    liveListings: 0,
    listingsRemovedByAdmin: 0,
    upheldReports: 0,
    avatarUrl: null,
    bannedReason: null,
    ...overrides,
  };
}

describe("AdminUsersClient admin protection", () => {
  beforeEach(() => {
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: true,
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("hides the ban button and labels ADMIN accounts as ผู้ดูแลระบบ", () => {
    const peerAdmin = makeAdminUser({
      id: "22222222-2222-4222-8222-222222222222",
      name: "แอดมินอีกคน",
      role: "ADMIN",
    });

    render(
      <AdminUsersClient
        currentAdminId="11111111-1111-4111-8111-111111111111"
        initialUsers={[peerAdmin]}
        initialDetail={{ user: peerAdmin, listings: [] }}
        initialQuery={{ q: "" }}
        nowIso="2026-12-15T12:00:00.000Z"
      />,
    );

    expect(screen.getAllByText("ผู้ดูแลระบบ").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("บัญชีผู้ดูแลระบบไม่สามารถถูกแบนได้")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "แบนผู้ใช้" })).toBeNull();
  });

  it("still shows the ban button for regular active USER accounts", () => {
    const regularUser = makeAdminUser({
      id: "33333333-3333-4333-8333-333333333333",
      name: "ผู้ขายทั่วไป",
      role: "USER",
    });

    render(
      <AdminUsersClient
        currentAdminId="11111111-1111-4111-8111-111111111111"
        initialUsers={[regularUser]}
        initialDetail={{ user: regularUser, listings: [] }}
        initialQuery={{ q: "" }}
        nowIso="2026-12-15T12:00:00.000Z"
      />,
    );

    expect(screen.queryByText("ผู้ดูแลระบบ")).toBeNull();
    expect(screen.getByRole("button", { name: "แบนผู้ใช้" })).toBeTruthy();
  });

  it("offers only the ทั้งหมด / ถูกแบน / ลบบัญชีแล้ว filters", () => {
    const regularUser = makeAdminUser({});

    render(
      <AdminUsersClient
        initialUsers={[regularUser]}
        initialDetail={{ user: regularUser, listings: [] }}
        initialQuery={{ q: "" }}
        nowIso="2026-12-15T12:00:00.000Z"
      />,
    );

    expect(screen.getByRole("button", { name: "ทั้งหมด" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ถูกแบน" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "ลบบัญชีแล้ว" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "ใช้งาน" })).toBeNull();
  });
});
