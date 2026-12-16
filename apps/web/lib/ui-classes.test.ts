import { describe, expect, it } from "vitest";
import { resolveDefaultDisplayClass } from "./ui-classes";

describe("resolveDefaultDisplayClass", () => {
  it("omits default display when className includes a base display class like hidden", () => {
    expect(resolveDefaultDisplayClass("inline-flex", "hidden md:inline-flex")).toBe("");
    expect(resolveDefaultDisplayClass("inline-flex", "hidden opacity-45")).toBe("");
    expect(resolveDefaultDisplayClass("flex", "hidden md:flex")).toBe("");
    expect(resolveDefaultDisplayClass("inline-flex", "!hidden")).toBe("");
    expect(resolveDefaultDisplayClass("inline-flex", "hidden!")).toBe("");
    expect(resolveDefaultDisplayClass("inline-flex", "flex gap-2")).toBe("");
  });

  it("keeps default display when className only uses responsive display variants or non-display utilities", () => {
    expect(resolveDefaultDisplayClass("inline-flex", "")).toBe("inline-flex");
    expect(resolveDefaultDisplayClass("inline-flex", "opacity-45 pointer-events-none")).toBe(
      "inline-flex",
    );
    expect(resolveDefaultDisplayClass("inline-flex", "md:hidden")).toBe("inline-flex");
    expect(resolveDefaultDisplayClass("flex", "min-w-0 flex-col")).toBe("flex");
  });
});
