import type { AdminUser } from "@chula-marketplace/shared";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminUsersClient } from "./admin-users-client";

const { queryUsersMock, fetchUserDetailMock } = vi.hoisted(() => ({
  queryUsersMock: vi.fn<(q: unknown) => Promise<unknown>>(),
  fetchUserDetailMock: vi.fn<(id: string) => Promise<unknown>>(async () => ({
    ok: false,
    code: "NOT_FOUND",
  })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ showToast: vi.fn() }),
}));

vi.mock("@/app/admin/actions", () => ({
  banAdminUserAction: vi.fn(),
  fetchAdminUserDetailAction: (id: string) => fetchUserDetailMock(id),
  queryAdminUsersAction: (q: unknown) => queryUsersMock(q),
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
    queryUsersMock.mockReset();
    fetchUserDetailMock.mockReset();
    fetchUserDetailMock.mockResolvedValue({ ok: false, code: "NOT_FOUND" });
    window.history.replaceState(null, "", "/");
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

  it("drops stale out-of-order query responses and syncs when query props change", async () => {
    let resolveFirst!: (val: unknown) => void;
    let resolveSecond!: (val: unknown) => void;
    queryUsersMock
      .mockReturnValueOnce(new Promise((r) => (resolveFirst = r)))
      .mockReturnValueOnce(new Promise((r) => (resolveSecond = r)));

    const userA = makeAdminUser({ id: "33333333-3333-4333-8333-333333333333", name: "ผู้ใช้ A" });
    const bannedUser = makeAdminUser({
      id: "44444444-4444-4444-8444-444444444444",
      name: "ผู้ใช้ B",
      status: "BANNED",
    });
    const deletedUser = makeAdminUser({
      id: "55555555-5555-4555-8555-555555555555",
      name: "ผู้ใช้ C",
      status: "DELETED",
    });

    const { rerender } = render(
      <AdminUsersClient
        initialUsers={[userA]}
        initialDetail={{ user: userA, listings: [] }}
        initialSelectedId={userA.id}
        initialQuery={{ q: userA.id }}
        nowIso="2026-12-15T12:00:00.000Z"
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "ถูกแบน" }));
    fireEvent.click(screen.getByRole("button", { name: "ลบบัญชีแล้ว" }));

    await act(async () => {
      resolveSecond({ ok: true, data: { users: [deletedUser] } });
    });
    expect(screen.getAllByText("ผู้ใช้ C").length).toBeGreaterThanOrEqual(1);

    await act(async () => {
      resolveFirst({ ok: true, data: { users: [bannedUser] } });
    });
    expect(screen.queryByText("ผู้ใช้ B")).toBeNull();
    expect(screen.getAllByText("ผู้ใช้ C").length).toBeGreaterThanOrEqual(1);

    rerender(
      <AdminUsersClient
        initialUsers={[userA]}
        initialDetail={{ user: userA, listings: [] }}
        initialSelectedId={userA.id}
        initialQuery={{ q: "" }}
        nowIso="2026-12-15T12:00:00.000Z"
      />,
    );
    expect((screen.getByPlaceholderText("ค้นหาชื่อหรือรหัสผู้ใช้") as HTMLInputElement).value).toBe("");
    expect(screen.getAllByText("ผู้ใช้ A").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("ผู้ใช้ C")).toBeNull();
  });
});
