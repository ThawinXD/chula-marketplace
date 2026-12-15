import { describe, expect, it } from "vitest";
import { computeOgCardVersion } from "./og-version";

describe("computeOgCardVersion", () => {
  const base = {
    title: "พัดลมตั้งโต๊ะ Hatari 16 นิ้ว สีขาว",
    priceThb: 350,
    categoryName: "เครื่องใช้ไฟฟ้า",
    dormName: "ตึกจำปี",
  };

  it("returns a deterministic 8-char lowercase hex token", () => {
    const v1 = computeOgCardVersion(base);
    const v2 = computeOgCardVersion({ ...base });

    expect(v1).toMatch(/^[0-9a-f]{8}$/);
    expect(v1).toBe(v2);
  });

  it("changes when title, priceThb, categoryName, or dormName changes", () => {
    const baseline = computeOgCardVersion(base);

    expect(
      computeOgCardVersion({ ...base, title: "พัดลมตั้งโต๊ะ Hatari 16 นิ้ว สีชมพู" }),
    ).not.toBe(baseline);
    expect(computeOgCardVersion({ ...base, priceThb: 300 })).not.toBe(baseline);
    expect(computeOgCardVersion({ ...base, priceThb: 0 })).not.toBe(baseline);
    expect(computeOgCardVersion({ ...base, categoryName: "ของใช้ในห้อง" })).not.toBe(baseline);
    expect(computeOgCardVersion({ ...base, dormName: "ตึกชวนชม" })).not.toBe(baseline);
    expect(computeOgCardVersion({ ...base, dormName: "" })).not.toBe(baseline);
  });

  it("stays stable when unrendered fields like description or seller metadata differ", () => {
    const itemA = {
      ...base,
      description: "สภาพดี ใช้งานมา 1 เทอม",
      viewCount: 12,
      sellerName: "นิสิต ก.",
    };
    const itemB = {
      ...base,
      description: "อัปเดตรายละเอียดใหม่ นัดรับใต้ตึกได้ทุกวัน",
      viewCount: 999,
      sellerName: "นิสิต ข.",
    };

    const versionA = computeOgCardVersion({
      title: itemA.title,
      priceThb: itemA.priceThb,
      categoryName: itemA.categoryName,
      dormName: itemA.dormName,
    });
    const versionB = computeOgCardVersion({
      title: itemB.title,
      priceThb: itemB.priceThb,
      categoryName: itemB.categoryName,
      dormName: itemB.dormName,
    });

    expect(versionA).toBe(versionB);
  });

  it("distinguishes Thai stacked diacritics and field boundaries", () => {
    const stackedA = computeOgCardVersion({ ...base, title: "ที่ตั้งน้ำดื่มปั๊มอัตโนมัติ" });
    const stackedB = computeOgCardVersion({ ...base, title: "ทตงนาดมปมอตโนมต" });
    expect(stackedA).not.toBe(stackedB);

    // JSON array serialization prevents boundary collisions between adjacent string fields
    const boundaryA = computeOgCardVersion({
      title: "AB",
      priceThb: 100,
      categoryName: "CD",
      dormName: "EF",
    });
    const boundaryB = computeOgCardVersion({
      title: "A",
      priceThb: 100,
      categoryName: "BCD",
      dormName: "EF",
    });
    expect(boundaryA).not.toBe(boundaryB);
  });
});
