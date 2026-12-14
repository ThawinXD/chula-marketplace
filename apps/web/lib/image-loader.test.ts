import { describe, expect, it } from "vitest";
import cdnLoader from "./image-loader";

describe("cdnLoader", () => {
  it("selects -thumb.webp for widths <= 400 and -full.webp above 400", () => {
    const base = "https://img.example.com/items/abc/img-1";
    expect(cdnLoader({ src: base, width: 320 })).toBe(`${base}-thumb.webp`);
    expect(cdnLoader({ src: base, width: 400 })).toBe(`${base}-thumb.webp`);
    expect(cdnLoader({ src: base, width: 800 })).toBe(`${base}-full.webp`);
  });

  it("passes through local static assets and already-suffixed image URLs", () => {
    expect(cdnLoader({ src: "/og-default.png", width: 1200 })).toBe("/og-default.png");
    expect(cdnLoader({ src: "https://img.example.com/avatars/a1.webp", width: 256 })).toBe(
      "https://img.example.com/avatars/a1.webp",
    );
  });
});
