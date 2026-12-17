import { cleanup, render, screen } from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CreateListingForm } from "./create-listing-form";

let search = new URLSearchParams();
vi.mock("next/navigation", () => ({
  useSearchParams: () => search,
}));

let mounts = 0;
vi.mock("./listing-form", () => ({
  PUBLISHED_PARAM: "published",
  ListingForm: () => {
    useEffect(() => {
      mounts += 1;
    }, []);
    return <p>form</p>;
  },
}));

const props = {} as Parameters<typeof CreateListingForm>[0];

describe("CreateListingForm", () => {
  beforeEach(() => {
    mounts = 0;
    search = new URLSearchParams();
  });
  afterEach(cleanup);

  it("starts a fresh form when the published marker leaves the URL", () => {
    const { rerender } = render(<CreateListingForm {...props} />);
    expect(screen.getByText("form")).toBeTruthy();
    expect(mounts).toBe(1);

    // Publishing puts ?published=<id> in the URL: the same form stays (it shows its success panel).
    search = new URLSearchParams("published=item-1");
    rerender(<CreateListingForm {...props} />);
    expect(mounts).toBe(1);

    // Clicking "ลงขาย" goes to /sell: a new form.
    search = new URLSearchParams();
    rerender(<CreateListingForm {...props} />);
    expect(mounts).toBe(2);
  });

  it("keeps the form while the URL doesn't change", () => {
    const { rerender } = render(<CreateListingForm {...props} />);
    rerender(<CreateListingForm {...props} />);
    rerender(<CreateListingForm {...props} />);
    expect(mounts).toBe(1);
  });
});
