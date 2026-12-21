import type { ItemImageDetail } from "@chula-marketplace/shared";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PhotoGallery } from "./photo-gallery";

vi.mock("@/components/ui/listing-image", () => ({
  ListingImage: ({ baseUrl, alt }: { baseUrl?: string | null; alt: string }) => (
    <span role="img" aria-label={alt} data-src={baseUrl ?? ""} />
  ),
}));
vi.mock("next/image", () => ({
  default: ({
    src,
    alt,
    onClick,
    "data-testid": testId,
  }: {
    src: string;
    alt: string;
    onClick?: React.MouseEventHandler;
    "data-testid"?: string;
  }) => <span role="img" aria-label={alt} data-src={src} data-testid={testId} onClick={onClick} />,
}));

const images: ItemImageDetail[] = ["a", "b", "c"].map((id) => ({
  id,
  baseUrl: `https://img.example.test/items/x/${id}`,
  width: 1200,
  height: 900,
}));

afterEach(cleanup);

const viewer = () => screen.getByRole("dialog", { name: /รูปภาพ/ });
const shownSrc = () => within(viewer()).getByTestId("photo-viewer-photo").getAttribute("data-src");

describe("PhotoGallery full image view", () => {
  it("opens the photo being shown, uncropped, and closes back to it", () => {
    render(<PhotoGallery images={images} title="พัดลม" />);
    fireEvent.click(screen.getByRole("button", { name: "รูปถัดไป" }));
    const open = screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 2 จาก 3" });

    fireEvent.click(open);

    expect(within(viewer()).getByText("2 / 3")).toBeTruthy();
    expect(shownSrc()).toBe(`${images[1]!.baseUrl}-full.webp`);
    expect(document.activeElement?.getAttribute("aria-label")).toBe("ปิด");

    fireEvent.click(within(viewer()).getByRole("button", { name: "ปิด" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(open);
  });

  it("moves with arrow keys and thumbnails, wraps around, and keeps the page on the last photo viewed", () => {
    render(<PhotoGallery images={images} title="พัดลม" />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 1 จาก 3" }));

    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(within(viewer()).getByText("3 / 3")).toBeTruthy();
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(within(viewer()).getByText("1 / 3")).toBeTruthy();
    fireEvent.click(within(viewer()).getByRole("button", { name: "ดูรูปที่ 2" }));
    expect(shownSrc()).toBe(`${images[1]!.baseUrl}-full.webp`);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 2 จาก 3" })).toBeTruthy();
  });

  it("changes photo on a horizontal swipe but not on a short or vertical one", () => {
    render(<PhotoGallery images={images} title="พัดลม" />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 1 จาก 3" }));
    const stage = within(viewer()).getByTestId("photo-viewer-stage");

    fireEvent.pointerDown(stage, { clientX: 300, clientY: 400, pointerType: "touch" });
    fireEvent.pointerUp(stage, { clientX: 180, clientY: 410, pointerType: "touch" });
    expect(within(viewer()).getByText("2 / 3")).toBeTruthy();

    fireEvent.pointerDown(stage, { clientX: 300, clientY: 400, pointerType: "touch" });
    fireEvent.pointerUp(stage, { clientX: 280, clientY: 600, pointerType: "touch" });
    expect(within(viewer()).getByText("2 / 3")).toBeTruthy();
  });

  it("closes when the dark background is clicked, not the photo", () => {
    render(<PhotoGallery images={images} title="พัดลม" />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 1 จาก 3" }));

    fireEvent.click(within(viewer()).getByTestId("photo-viewer-photo"));
    expect(screen.queryByRole("dialog")).not.toBeNull();
    fireEvent.click(within(viewer()).getByTestId("photo-viewer-stage"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows no counter, arrows or thumbnails for a single photo", () => {
    render(<PhotoGallery images={images.slice(0, 1)} title="พัดลม" />);
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปเต็ม" }));

    expect(within(viewer()).queryByText("1 / 1")).toBeNull();
    expect(within(viewer()).queryByRole("button", { name: "รูปถัดไป" })).toBeNull();
    expect(within(viewer()).queryByRole("button", { name: "ดูรูปที่ 1" })).toBeNull();
  });

  it("hides the page arrows on mobile and changes photo with a swipe instead", () => {
    render(<PhotoGallery images={images} title="พัดลม" />);
    expect(screen.getByRole("button", { name: "รูปถัดไป" }).className).toContain("hidden md:inline-flex");

    const photo = screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 1 จาก 3" }).parentElement!;
    fireEvent.touchStart(photo, { touches: [{ clientX: 300, clientY: 200 }] });
    fireEvent.touchEnd(photo, { changedTouches: [{ clientX: 180, clientY: 210 }] });
    expect(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 2 จาก 3" })).toBeTruthy();

    fireEvent.touchStart(photo, { touches: [{ clientX: 100, clientY: 200 }] });
    fireEvent.touchEnd(photo, { changedTouches: [{ clientX: 220, clientY: 205 }] });
    expect(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 1 จาก 3" })).toBeTruthy();

    fireEvent.touchStart(photo, { touches: [{ clientX: 100, clientY: 200 }] });
    fireEvent.touchEnd(photo, { changedTouches: [{ clientX: 110, clientY: 400 }] });
    expect(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 1 จาก 3" })).toBeTruthy();
  });

  it("ignores swipe while zoomed or multi-touch and clamps index if images shrink", () => {
    const { rerender } = render(<PhotoGallery images={images} title="พัดลม" />);
    // Navigate to slide 3 (index 2)
    fireEvent.click(screen.getByRole("button", { name: "รูปก่อนหน้า" }));
    expect(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 3 จาก 3" })).toBeTruthy();

    // Open viewer and simulate two-finger pinch gesture -> must stay on slide 3
    fireEvent.click(screen.getByRole("button", { name: "ดูรูปเต็ม รูปที่ 3 จาก 3" }));
    const stage = within(viewer()).getByTestId("photo-viewer-stage");
    fireEvent.pointerDown(stage, { pointerId: 1, clientX: 300, clientY: 400 });
    fireEvent.pointerDown(stage, { pointerId: 2, clientX: 200, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 1, clientX: 100, clientY: 400 });
    fireEvent.pointerUp(stage, { pointerId: 2, clientX: 200, clientY: 400 });
    expect(within(viewer()).getByText("3 / 3")).toBeTruthy();

    // Close viewer and shrink images to 1 item -> label/counter must clamp cleanly
    fireEvent.keyDown(window, { key: "Escape" });
    rerender(<PhotoGallery images={images.slice(0, 1)} title="พัดลม" />);
    expect(screen.getByRole("button", { name: "ดูรูปเต็ม" })).toBeTruthy();
  });
});
