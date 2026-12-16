import type { ItemCard as ItemCardData } from "@chula-marketplace/shared";
import { cleanup, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ItemCard } from "./item-card";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/components/ui/listing-image", () => ({
  ListingImage: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));

const item: ItemCardData = {
  id: "0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
  title: "พัดลมตั้งพื้น 16 นิ้ว",
  priceThb: 350,
  categoryId: 1,
  dormBuildingId: 1,
  coverImageBaseUrl: "https://img.example.test/items/x/y",
  sellerVerified: true,
  publishedAt: "2026-12-16T08:00:00.000Z",
};

afterEach(cleanup);

describe("ItemCard Chula badge", () => {
  it("shows a pink นิสิตจุฬาฯ pill at the photo's top-left when the seller is verified", () => {
    render(<ItemCard item={item} />);

    const label = screen.getByText("นิสิตจุฬาฯ");
    const pill = label.closest("span[title]");
    expect(pill).not.toBeNull();
    expect(pill?.getAttribute("title")).toBe("นิสิตจุฬาฯ ยืนยันแล้ว");
    for (const cls of ["absolute", "left-2", "top-2", "rounded-full", "bg-primary", "text-on-primary"]) {
      expect(pill?.className.split(" ")).toContain(cls);
    }
    expect(screen.getByRole("link").textContent).toContain("นิสิตจุฬาฯ ยืนยันแล้ว");
  });

  it("shows no badge at all when the seller isn't verified", () => {
    render(<ItemCard item={{ ...item, sellerVerified: false }} />);

    expect(screen.queryByText(/นิสิตจุฬาฯ/)).toBeNull();
  });

  it("wraps long unbroken titles safely inside grid cards", () => {
    const unbrokenTitle = "test" + "t".repeat(76);
    render(<ItemCard item={{ ...item, title: unbrokenTitle }} />);

    const link = screen.getByRole("link");
    const heading = screen.getByRole("heading", { name: unbrokenTitle });
    expect(link.className.split(" ")).toContain("min-w-0");
    expect(heading.className.split(" ")).toContain("wrap-anywhere");
  });

  it("omits base flex class when hidden responsive override is passed", () => {
    render(<ItemCard item={item} className="hidden md:flex" />);

    const tokens = screen.getByRole("link").className.split(/\s+/);
    expect(tokens).toContain("hidden");
    expect(tokens).toContain("md:flex");
    expect(tokens).not.toContain("flex");
  });
});
