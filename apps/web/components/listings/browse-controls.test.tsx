import type { Lookup } from "@chula-marketplace/shared";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
const status = vi.hoisted(() => ({ isOffline: false, isSearchDegraded: false }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: nav.push }),
}));

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/layout/status-provider", () => ({
  useSiteStatus: () => ({
    status: status.isOffline ? "down" : status.isSearchDegraded ? "degraded" : "ok",
    isOffline: status.isOffline,
    isSearchDegraded: status.isSearchDegraded,
    maintenanceBanner: null,
    announcement: null,
    dismissAnnouncement: vi.fn(),
  }),
}));

const {
  BrowseToolbarControls,
  DesktopFilterSidebar,
  MobileSearchAndCategories,
  OfflineUpdatedLabel,
} = await import("./browse-controls");

const CATEGORIES: Lookup[] = [
  { id: 1, slug: "electronics", nameTh: "อิเล็กทรอนิกส์", shortNameTh: "อิเล็กทรอนิกส์", nameEn: "Electronics" },
  { id: 2, slug: "appliances", nameTh: "เครื่องใช้ไฟฟ้า", shortNameTh: "เครื่องใช้ไฟฟ้า", nameEn: "Appliances" },
];

const DORMS: Lookup[] = [
  { id: 1, slug: "champi", nameTh: "ตึกจำปี", shortNameTh: "จำปี", nameEn: "Champi" },
  { id: 2, slug: "champa", nameTh: "ตึกจำปา", shortNameTh: "จำปา", nameEn: "Champa" },
];

describe("browse-controls", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    status.isOffline = false;
    status.isSearchDegraded = false;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("renders option rows without checkboxes for categories and dorms in DesktopFilterSidebar", () => {
    render(
      <DesktopFilterSidebar
        categories={CATEGORIES}
        dormBuildings={DORMS}
        filters={{ dorm: "champa" }}
        liveTotalCount={128}
        liveCategoryCounts={{ "1": 12, "2": 22 }}
      />,
    );

    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);

    const allCatsLink = screen.getByRole("link", { name: /ทั้งหมด/ });
    expect(allCatsLink.getAttribute("href")).toBe("/browse?dorm=champa");
    expect(screen.getByText("128")).toBeTruthy();
    expect(screen.getByText("22")).toBeTruthy();

    const allDormsLink = screen.getByRole("link", { name: "ทุกตึก" });
    expect(allDormsLink.getAttribute("href")).toBe("/");

    const champaLink = screen.getByRole("link", { name: "ตึกจำปา" });
    expect(champaLink.getAttribute("href")).toBe("/browse?dorm=champa");
  });

  it("validates inverted price ranges without dropping filters", () => {
    render(
      <DesktopFilterSidebar
        categories={CATEGORIES}
        dormBuildings={DORMS}
        filters={{ category: "appliances", dorm: "champa" }}
      />,
    );

    fireEvent.change(screen.getByLabelText("ต่ำสุด"), { target: { value: "800" } });
    fireEvent.change(screen.getByLabelText("สูงสุด"), { target: { value: "200" } });
    fireEvent.click(screen.getByRole("button", { name: "ใช้ช่วงราคา" }));

    expect(screen.getByRole("alert").textContent).toBe("ราคาต่ำสุดต้องไม่เกินราคาสูงสุด");
    expect(nav.push).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("ต่ำสุด"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("สูงสุด"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "ใช้ช่วงราคา" }));

    expect(nav.push).toHaveBeenCalledWith(
      "/browse?category=appliances&dorm=champa&minPrice=100&maxPrice=500",
    );
  });

  it("keeps cached category links active offline while disabling dorm rows and sort", () => {
    status.isOffline = true;
    render(
      <div>
        <DesktopFilterSidebar categories={CATEGORIES} dormBuildings={DORMS} filters={{}} />
        <BrowseToolbarControls categories={CATEGORIES} dormBuildings={DORMS} filters={{}} />
        <MobileSearchAndCategories categories={CATEGORIES} dormBuildings={DORMS} filters={{}} />
      </div>,
    );

    const appliancesLinks = screen.getAllByRole("link", { name: /เครื่องใช้ไฟฟ้า/ });
    expect(appliancesLinks.length).toBeGreaterThan(0);
    for (const link of appliancesLinks) {
      expect(link.getAttribute("href")).toBe("/c/appliances");
    }

    expect(screen.queryByRole("link", { name: "ทุกตึก" })).toBeNull();
    expect(screen.getByText("ทุกตึก").getAttribute("aria-disabled")).toBe("true");
    const sort = screen.getByRole("button", { name: "ใหม่ล่าสุด" }) as HTMLButtonElement;
    expect(sort.disabled).toBe(true);
    // Mobile hides the sort and filter buttons; desktop keeps sort in place, disabled.
    const toolbarClasses = sort.parentElement?.parentElement?.className.split(" ") ?? [];
    expect(toolbarClasses).toContain("hidden");
    expect(toolbarClasses).toContain("md:flex");
    // The dorm and price groups fade as a whole, headings included.
    for (const heading of ["ตึก", "ช่วงราคา (บาท)"]) {
      const section = screen.getByRole("heading", { name: heading }).closest("section");
      expect(section?.className.split(" ")).toContain("opacity-40");
    }
  });

  it("colours the open desktop sort trigger's text, not just its border", () => {
    render(<BrowseToolbarControls categories={CATEGORIES} dormBuildings={DORMS} filters={{}} />);

    const sort = screen.getByRole("button", { name: "ใหม่ล่าสุด" });
    expect(sort.className.split(" ")).toContain("text-text");
    fireEvent.click(sort);
    expect(sort.className.split(" ")).toContain("text-primary");
    expect(sort.className.split(" ")).toContain("border-primary");
  });

  it("shows full-name active filter chips in mobile search mode", () => {
    render(
      <MobileSearchAndCategories
        categories={CATEGORIES}
        dormBuildings={DORMS}
        filters={{ q: "พัดลม", category: "appliances", dorm: "champa", maxPrice: 500 }}
        totalResults={8}
      />,
    );

    expect(screen.getByRole("button", { name: "ตัวกรอง (3)" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /เครื่องใช้ไฟฟ้า/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /ตึกจำปา/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: /ไม่เกิน ฿500/ })).toBeTruthy();
  });

  it("renders OfflineUpdatedLabel only after client mount when offline to prevent SSR hydration mismatch", async () => {
    vi.useFakeTimers();
    try {
      status.isOffline = true;
      const nowIso = new Date(Date.now() - 5 * 60_000).toISOString();
      const { container } = render(<OfflineUpdatedLabel nowIso={nowIso} />);

      // Must render nothing on initial SSR/hydration pass before mount timer runs.
      expect(container.textContent).toBe("");

      await act(async () => {
        await vi.advanceTimersByTimeAsync(0);
      });
      expect(container.textContent).toContain("อัปเดตล่าสุด 5 นาทีที่แล้ว");
    } finally {
      vi.useRealTimers();
    }
  });

  it("resets unsubmitted search input text when React <Activity> re-activates MobileSearchAndCategories", async () => {
    const { rerender } = render(
      <Activity mode="visible">
        <MobileSearchAndCategories categories={CATEGORIES} dormBuildings={DORMS} filters={{}} />
      </Activity>,
    );
    const input = screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "พัดลม" } });
    expect(input.value).toBe("พัดลม");

    rerender(
      <Activity mode="hidden">
        <MobileSearchAndCategories categories={CATEGORIES} dormBuildings={DORMS} filters={{}} />
      </Activity>,
    );
    rerender(
      <Activity mode="visible">
        <MobileSearchAndCategories categories={CATEGORIES} dormBuildings={DORMS} filters={{}} />
      </Activity>,
    );
    await act(async () => {});
    expect((screen.getByLabelText("ค้นหาประกาศ") as HTMLInputElement).value).toBe("");
  });
});
