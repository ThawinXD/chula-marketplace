import { describe, expect, it } from "vitest";
import { computeCropLayout, computeSourceCropRect } from "./avatar-crop";

describe("avatar crop geometry", () => {
  it("uses cover fit at zoom=1 for landscape photos and clamps pan offsets", () => {
    const layout = computeCropLayout({
      imgWidth: 1600,
      imgHeight: 800,
      viewportSize: 280,
      zoom: 1,
      offsetX: 500,
      offsetY: 500,
    });

    expect(layout.drawnHeight).toBeCloseTo(280, 5);
    expect(layout.drawnWidth).toBeCloseTo(560, 5);
    expect(layout.maxOffsetX).toBeCloseTo(140, 5);
    expect(layout.maxOffsetY).toBeCloseTo(0, 5);
    expect(layout.clampedOffsetX).toBeCloseTo(140, 5);
    expect(layout.clampedOffsetY).toBe(0);
  });

  it("maps centered square cutout back to source pixel coordinates across zoom", () => {
    const center = computeSourceCropRect({
      imgWidth: 1000,
      imgHeight: 1000,
      viewportSize: 280,
      zoom: 2,
      offsetX: 0,
      offsetY: 0,
    });

    expect(center.sw).toBeCloseTo(500, 5);
    expect(center.sh).toBeCloseTo(500, 5);
    expect(center.sx).toBeCloseTo(250, 5);
    expect(center.sy).toBeCloseTo(250, 5);
  });

  it("clamps pan edges without going outside the source image bounds", () => {
    const rect = computeSourceCropRect({
      imgWidth: 800,
      imgHeight: 1200,
      viewportSize: 280,
      zoom: 1,
      offsetX: -999,
      offsetY: -999,
    });

    expect(rect.sx).toBeGreaterThanOrEqual(0);
    expect(rect.sy).toBeGreaterThanOrEqual(0);
    expect(rect.sx + rect.sw).toBeLessThanOrEqual(800.001);
    expect(rect.sy + rect.sh).toBeLessThanOrEqual(1200.001);
  });
});
