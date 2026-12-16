import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { E2EDbHarness, type SeededListing, type SeededUser } from "./helpers/db-harness";
import { readPngDimensions } from "./helpers/png-gen";

const SCREENSHOT_DIR = resolve(__dirname, "screenshots");

test.describe("05 — Visual OG cards, responsive/a11y spot-checks & security headers", () => {
  const harness = new E2EDbHarness();
  let seller: SeededUser;
  let sellerToken: string;
  let admin: SeededUser;
  let adminToken: string;
  let stackedItem: SeededListing;
  let longTitleItem: SeededListing;
  let freeItem: SeededListing;
  let noDormItem: SeededListing;
  let endedItem: SeededListing;

  test.beforeAll(async () => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const lookups = await harness.getLookups();
    const cat = lookups.categories[0]!;
    const dorm = lookups.dorms[0]!;

    seller = await harness.createUser({
      publicName: "เจ้าของลับ ห้ามโผล่.",
      displayName: "ชื่อจริงห้ามโผล่ในโอจี",
    });
    sellerToken = (await harness.createSession(seller.id)).rawToken;

    admin = await harness.createUser({
      role: "ADMIN",
      publicName: "แอดมินตรวจ.",
      displayName: "แอดมินตรวจ E2E",
    });
    adminToken = (await harness.createSession(admin.id)).rawToken;

    stackedItem = await harness.seedListing({
      sellerId: seller.id,
      title: "ที่ตั้งน้ำดื่มปั๊มอัตโนมัติ ปั๊มน้ำที่ตั้งง่ายพร้อมสายชาร์จ",
      priceThb: 290,
      categorySlug: cat.slug,
      dormSlug: dorm.slug,
    });

    longTitleItem = await harness.seedListing({
      sellerId: seller.id,
      title: "โต๊ะญี่ปุ่นพับได้ขนาดใหญ่ลายไม้สีอ่อนแข็งแรงมากใช้เรียนออนไลน์และวางโน้ตบุ๊กได้",
      priceThb: 550,
      categorySlug: cat.slug,
      dormSlug: dorm.slug,
    });

    freeItem = await harness.seedListing({
      sellerId: seller.id,
      title: "กล่องเก็บของพลาสติกใส แจกฟรีมารับใต้ตึกได้เลย",
      priceThb: 0,
      categorySlug: cat.slug,
      dormSlug: dorm.slug,
    });

    noDormItem = await harness.seedListing({
      sellerId: seller.id,
      title: "หนังสือสรุปแคลคูลัส 1 จุฬาฯ สภาพดีมาก",
      priceThb: 120,
      categorySlug: cat.slug,
      dormSlug: null,
    });

    endedItem = await harness.seedListing({
      sellerId: seller.id,
      title: "รายการขายแล้วต้องตกไปรูปเริ่มต้น",
      priceThb: 199,
      categorySlug: cat.slug,
      dormSlug: dorm.slug,
      status: "SOLD",
      indexInSearch: false,
    });
  });

  test.afterAll(async () => {
    await harness.cleanup();
    await harness.close();
  });

  test("renders 1200x630 text-only OG PNGs for all edge cases and keeps photos & seller data out of meta tags", async ({
    page,
    request,
  }) => {
    const cases: Array<{ name: string; url: string }> = [
      { name: "og-1-stacked-diacritics", url: `/og/items/${stackedItem.id}` },
      { name: "og-2-80char-clipped", url: `/og/items/${longTitleItem.id}` },
      { name: "og-3-free-item", url: `/og/items/${freeItem.id}` },
      { name: "og-4-no-dorm", url: `/og/items/${noDormItem.id}` },
      { name: "og-5-ended-fallback", url: `/og/items/${endedItem.id}` },
      { name: "og-6-missing-fallback", url: `/og/items/00000000-0000-4000-8000-000000000000` },
    ];

    const defaultRes = await request.get("/og-default.png");
    expect(defaultRes.status()).toBe(200);
    const defaultBytes = await defaultRes.body();

    for (const c of cases) {
      const res = await request.get(c.url);
      expect(res.status(), c.name).toBe(200);
      expect(res.headers()["content-type"], c.name).toContain("image/png");
      const buf = await res.body();
      const dims = readPngDimensions(buf);
      expect(dims, c.name).toEqual({ width: 1200, height: 630 });

      // Save the generated PNG directly for visual inspection
      writeFileSync(resolve(SCREENSHOT_DIR, `${c.name}.png`), buf);

      if (c.name.includes("fallback")) {
        expect(Buffer.compare(buf, defaultBytes), c.name).toBe(0);
      } else {
        expect(Buffer.compare(buf, defaultBytes), `${c.name} should render listing card, not default fallback`).not.toBe(0);
      }
    }

    // Verify listing HTML meta tags never expose product photo URL or seller PII
    await page.goto(`/items/${stackedItem.id}`);
    const ogImage = await page.locator('meta[property="og:image"]').getAttribute("content");
    const twitterImage = await page.locator('meta[name="twitter:image"]').getAttribute("content");
    const ogDesc = await page.locator('meta[property="og:description"]').getAttribute("content");
    const headHtml = await page.locator("head").innerHTML();

    expect(ogImage).toMatch(new RegExp(`/og/items/${stackedItem.id}\\?v=[0-9a-f]{8}$`));
    expect(twitterImage).toMatch(new RegExp(`/og/items/${stackedItem.id}\\?v=[0-9a-f]{8}$`));
    expect(ogDesc).toContain(stackedItem.categoryNameTh);
    expect(headHtml).not.toContain("img.localhost:3902");
    expect(headHtml).not.toContain(seller.email);
    expect(headHtml).not.toContain(seller.publicName);
    expect(headHtml).not.toContain("ชื่อจริงห้ามโผล่ในโอจี");
    expect(headHtml).not.toContain("e2e_seller_line");

    // Verify brand favicon, SVG app icon, and 180x180 apple-touch-icon resolve and link cleanly
    const svgIconHref = await page
      .locator('head link[rel="icon"][type="image/svg+xml"]')
      .getAttribute("href");
    const appleIconHref = await page
      .locator('head link[rel="apple-touch-icon"]')
      .getAttribute("href");
    expect(svgIconHref).toMatch(/^\/icon\.svg/);
    expect(appleIconHref).toMatch(/^\/apple-icon\.png/);

    const icoRes = await request.get("/favicon.ico");
    expect(icoRes.status()).toBe(200);
    const icoBuf = await icoRes.body();
    expect(icoBuf.length).toBeGreaterThan(500);
    expect(icoBuf.subarray(0, 4)).toEqual(Buffer.from([0x00, 0x00, 0x01, 0x00]));

    const svgRes = await request.get(svgIconHref!);
    expect(svgRes.status()).toBe(200);
    expect(svgRes.headers()["content-type"]).toContain("image/svg+xml");
    expect(await svgRes.text()).toContain("#C2255C");

    const appleRes = await request.get(appleIconHref!);
    expect(appleRes.status()).toBe(200);
    expect(appleRes.headers()["content-type"]).toContain("image/png");
    expect(readPngDimensions(await appleRes.body())).toEqual({ width: 180, height: 180 });
  });

  test("verifies security headers on cached public routes and per-request nonce CSP on dynamic routes", async ({
    request,
  }) => {
    const cachedRoutes = ["/", `/c/${encodeURIComponent(stackedItem.categorySlug)}`, `/items/${stackedItem.id}`];
    for (const path of cachedRoutes) {
      const res = await request.get(path);
      expect(res.status(), path).toBe(200);
      const headers = res.headers();
      expect(headers["content-security-policy"], path).toContain("default-src 'self'");
      expect(headers["content-security-policy"], path).not.toContain("'nonce-");
      expect(headers["strict-transport-security"], path).toContain("max-age=63072000");
      expect(headers["x-content-type-options"], path).toBe("nosniff");
      expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
      expect(headers["permissions-policy"], path).toContain("geolocation=()");
    }

    const dynamicRoutes = ["/browse", "/search?q=test", "/sell", "/me/profile", "/admin/reports"];
    for (const path of dynamicRoutes) {
      const res = await request.get(path, { maxRedirects: 0 });
      const headers = res.headers();
      expect(headers["content-security-policy"], path).toContain("script-src 'self' 'nonce-");
      expect(headers["strict-transport-security"], path).toContain("max-age=63072000");
      expect(headers["x-content-type-options"], path).toBe("nosniff");
      expect(headers["referrer-policy"], path).toBe("strict-origin-when-cross-origin");
      expect(headers["permissions-policy"], path).toContain("camera=()");
    }
  });

  test("verifies desktop 1440px and mobile 390px layout, keyboard overlays, and prefers-reduced-motion skeletons", async ({
    context,
    page,
  }) => {
    await harness.authenticateContext(context, sellerToken);

    // 1. Desktop 1440x900 checks: no horizontal overflow, single search clear control, & keyboard Select on /sell
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const path of ["/", "/browse", `/items/${stackedItem.id}`, "/sell", "/me/profile"]) {
      await page.goto(path);
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `desktop overflow on ${path}`).toBeLessThanOrEqual(1);
    }

    await page.goto("/");
    const searchInput = page.locator('header input[type="search"]').first();
    await searchInput.fill("พัดลม");
    const clearBtn = page.locator('header button[aria-label="ล้างคำค้นหา"]');
    await expect(clearBtn).toHaveCount(1);
    const hasNativeClearHideRule = await page.evaluate(() =>
      Array.from(document.styleSheets).some((sheet) => {
        try {
          return Array.from(sheet.cssRules).some(
            (rule) =>
              rule instanceof CSSStyleRule &&
              rule.selectorText.includes("-webkit-search-cancel-button") &&
              rule.style.display === "none",
          );
        } catch {
          return false;
        }
      }),
    );
    expect(hasNativeClearHideRule).toBe(true);
    const inputBox = await searchInput.boundingBox();
    expect(inputBox).not.toBeNull();
    // Click near the right edge of the input where Blink places native ::-webkit-search-cancel-button
    await page.mouse.click(inputBox!.x + inputBox!.width - 10, inputBox!.y + inputBox!.height / 2);
    await expect(searchInput).toHaveValue("พัดลม");
    await clearBtn.click();
    await expect(searchInput).toHaveValue("");

    // Keyboard navigation on Select (/sell category combobox)
    await page.goto("/sell", { waitUntil: "networkidle" });
    const categoryCombo = page.locator("#input-category");
    await expect(categoryCombo).toBeVisible();
    await categoryCombo.focus();
    await categoryCombo.press("ArrowDown");
    await expect(categoryCombo).toHaveAttribute("aria-expanded", "true");
    await categoryCombo.press("ArrowDown");
    await categoryCombo.press("Enter");
    await expect(categoryCombo).toHaveAttribute("aria-expanded", "false");

    // 2. prefers-reduced-motion disables .skeleton-shimmer CSS animation
    await page.emulateMedia({ reducedMotion: "reduce" });
    const shimmerAnim = await page.evaluate(() => {
      const el = document.createElement("div");
      el.className = "skeleton-shimmer";
      document.body.appendChild(el);
      const name = getComputedStyle(el).animationName;
      el.remove();
      return name;
    });
    expect(shimmerAnim).toBe("none");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    // 3. Mobile 360x780 & 390x844 checks: viewport-fit=cover, header actions hidden, avatar & bottom nav fit cleanly
    const viewportContent = await page.locator('meta[name="viewport"]').getAttribute("content");
    expect(viewportContent).toContain("viewport-fit=cover");

    for (const vp of [
      { width: 360, height: 780 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      for (const path of ["/", "/browse", `/items/${stackedItem.id}`, "/sell", "/me"]) {
        await page.goto(path);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, `mobile ${vp.width}px overflow on ${path}`).toBeLessThanOrEqual(1);
      }

      await page.goto("/");
      const header = page.locator("header").first();
      await expect(header.getByRole("link", { name: "ลงขาย" })).toBeHidden();
      await expect(header.getByRole("link", { name: "ประกาศของฉัน" })).toBeHidden();
      const avatarLink = header.locator('a[href="/me"]');
      await expect(avatarLink).toBeVisible();
      const avatarBox = await avatarLink.boundingBox();
      expect(avatarBox).not.toBeNull();
      expect(avatarBox!.x + avatarBox!.width).toBeLessThanOrEqual(vp.width);

      const bottomNav = page.locator('nav[aria-label="เมนูหลัก"]');
      await expect(bottomNav).toBeVisible();
      const navBox = await bottomNav.boundingBox();
      expect(navBox).not.toBeNull();
      expect(navBox!.y + navBox!.height).toBeLessThanOrEqual(vp.height);
    }

    // Mobile FilterSheet opens and closes cleanly on Escape
    await page.goto("/browse");
    const filterBtn = page.getByRole("button", { name: /ตัวกรอง/ }).first();
    await expect(filterBtn).toBeVisible();
    await filterBtn.click();
    const filterSheet = page.getByRole("dialog", { name: /ตัวกรอง/ });
    await expect(filterSheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(filterSheet).toHaveCount(0);

    // 4. Desktop & mobile admin console layout check (no horizontal overflow)
    await harness.authenticateContext(context, adminToken);
    for (const vp of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto("/admin/reports");
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, `admin overflow at ${vp.width}px`).toBeLessThanOrEqual(1);
    }
  });
});
