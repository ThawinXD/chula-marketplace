import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminShell } from "./admin-shell";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/items",
}));

describe("AdminShell sidebar", () => {
  afterEach(cleanup);

  it("shows only ผู้ดูแลระบบ under the logo and keeps the reports badge pink off its page", () => {
    render(
      <AdminShell openReportsCount={4} pendingTakedownsCount={1}>
        <p>content</p>
      </AdminShell>,
    );

    expect(screen.getByText("ผู้ดูแลระบบ")).toBeTruthy();
    expect(screen.queryByText(/ผู้ดูแลระบบ \(/)).toBeNull();

    const reportsBadge = screen.getByText("4");
    expect(reportsBadge.className).toContain("bg-primary-soft");
    expect(reportsBadge.className).toContain("text-primary");

    const takedownsBadge = screen.getByText("1");
    expect(takedownsBadge.className).toContain("bg-surface-muted");
  });
});
