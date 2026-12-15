import { expect, test } from "@playwright/test";
import { E2EDbHarness, type SeededListing, type SeededUser } from "./helpers/db-harness";

test.describe("01 — Browse, search, listing detail, report & outage fallback", () => {
  const harness = new E2EDbHarness();
  let seller: SeededUser;
  let buyer: SeededUser;
  let buyerToken: string;
  let itemBooks: SeededListing;
  let itemDormB: SeededListing;
  const uniqueToken = `E2EQ${Date.now().toString(36).toUpperCase()}`;

  test.beforeAll(async () => {
    const lookups = await harness.getLookups();
    const cat1 = lookups.categories[0]!;
    const cat2 = lookups.categories[1] ?? cat1;
    const dorm1 = lookups.dorms[0]!;
    const dorm2 = lookups.dorms[1] ?? dorm1;

    seller = await harness.createUser({
      publicName: "พี่ขาย ทด.",
      displayName: "พี่ขาย ทดสอบ",
    });
    buyer = await harness.createUser({
      publicName: "น้องซื้อ ทด.",
      displayName: "น้องซื้อ ทดสอบ",
    });
    buyerToken = (await harness.createSession(buyer.id)).rawToken;

    itemBooks = await harness.seedListing({
      sellerId: seller.id,
      title: `พัดลมตั้งโต๊ะ ${uniqueToken}`,
      description: "ใช้งานดี ไม่มีตำหนิ นัดรับใต้ตึก",
      priceThb: 450,
      categorySlug: cat1.slug,
      dormSlug: dorm1.slug,
      contactLinks: { line: "e2e_seller_line_01" },
      tags: ["สภาพดี"],
    });

    itemDormB = await harness.seedListing({
      sellerId: seller.id,
      title: `โคมไฟอ่านหนังสือ ${uniqueToken}`,
      description: "สว่างปรับระดับได้",
      priceThb: 1200,
      categorySlug: cat2.slug,
      dormSlug: dorm2.slug,
      contactLinks: { instagram: "e2e_seller_ig" },
    });
  });

  test.afterAll(async () => {
    await harness.cleanup();
    await harness.close();
  });

  test("browses, filters by category/dorm/price, searches, and shows empty-search suggestions", async ({
    page,
  }) => {
    // Public cached home & category routes render cleanly
    await page.goto("/");
    await expect(page.locator("main")).toBeVisible();
    await page.goto(`/c/${encodeURIComponent(itemBooks.categorySlug)}`);
    await expect(page.locator("main")).toBeVisible();

    // Uncached dynamic /browse reflects freshly seeded listings immediately
    await page.goto(`/browse?category=${encodeURIComponent(itemBooks.categorySlug)}`);
    await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();

    // Search via /search?q=...
    await page.goto(`/search?q=${encodeURIComponent(uniqueToken)}`);
    await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(itemDormB.title) })).toBeVisible();

    // Price range filter narrows to only the 450 THB item
    await page.goto(
      `/search?q=${encodeURIComponent(uniqueToken)}&minPrice=100&maxPrice=600`,
    );
    await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();
    await expect(page.getByRole("link", { name: new RegExp(itemDormB.title) })).toHaveCount(0);

    // Dorm filter narrows to dorm1 only
    if (itemBooks.dormSlug && itemDormB.dormSlug && itemBooks.dormSlug !== itemDormB.dormSlug) {
      await page.goto(
        `/search?q=${encodeURIComponent(uniqueToken)}&dorm=${encodeURIComponent(itemBooks.dormSlug)}`,
      );
      await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(itemDormB.title) })).toHaveCount(0);
    }

    // Empty search result shows Thai empty state
    await page.goto(`/search?q=${encodeURIComponent("ZZZXYQ998877NONEXISTENT")}`);
    await expect(page.getByRole("heading", { name: /ไม่พบ .*ZZZXYQ998877NONEXISTENT/ })).toBeVisible();
  });

  test("enforces guest-to-login gate on listing detail, reveals contact for signed-in buyer, and submits report", async ({
    context,
    page,
  }) => {
    // 1. Guest view: contact is hidden behind guest CTA, clicking opens sign-in prompt, no raw seller email leaked
    await page.goto(`/items/${itemBooks.id}`);
    await expect(page.getByRole("heading", { name: itemBooks.title })).toBeVisible();
    await expect(page.getByText(/เข้าสู่ระบบเพื่อดู LINE/)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(seller.email);
    await expect(page.locator("body")).not.toContainText("e2e_seller_line_01");
    await page.getByRole("button", { name: "ดูช่องทางติดต่อ" }).click();
    const guestModal = page.getByRole("dialog");
    await expect(guestModal).toBeVisible();
    await expect(guestModal.locator(`a[href*="/api/auth/google/start"]`)).toBeVisible();
    await page.keyboard.press("Escape");

    // 2. Signed-in buyer view: reveal seller contact
    await harness.authenticateContext(context, buyerToken);
    await page.goto(`/items/${itemBooks.id}`);
    const revealBtn = page.getByRole("button", { name: "ดูช่องทางติดต่อ" });
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();
    const lineContactLink = page.getByRole("link", { name: "ติดต่อทาง LINE" });
    await expect(lineContactLink).toBeVisible();
    await expect(lineContactLink).toHaveAttribute("href", "e2e_seller_line_01");
    await expect(page.getByText(/เหลือสิทธิ์ดูช่องทางติดต่อวันนี้ 29 ครั้ง/)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(seller.email);

    // 3. Report flow from desktop report button
    const reportBtn = page.getByRole("button", { name: /^รายงาน/ }).first();
    await expect(reportBtn).toBeVisible();
    await reportBtn.click();

    const reportDialog = page.getByRole("dialog");
    await expect(reportDialog).toBeVisible();
    await reportDialog.locator('label input[type="radio"]').first().check({ force: true });
    const nextBtn = reportDialog.getByRole("button", { name: "ถัดไป" });
    if (await nextBtn.isVisible().catch(() => false)) {
      await nextBtn.click();
    }
    await reportDialog.locator("textarea").fill("ทดสอบระบบรายงานประกาศ E2E");
    await reportDialog.getByRole("button", { name: "ส่งรายงาน" }).click();

    await expect(reportDialog.getByText(/ส่งรายงานแล้ว/)).toBeVisible();
    await reportDialog.getByRole("button", { name: "กลับไปดูประกาศ" }).click();
    await expect(page.getByRole("button", { name: /รายงานแล้ว|รายงานประกาศนี้แล้ว/ }).first()).toBeVisible();
  });

  test("renders outage banner and degrades search controls while keeping cached category links usable", async ({
    page,
  }) => {
    await page.route("**/api/status", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ mode: "outage", announcement: null }),
      });
    });

    await page.goto("/");
    const banner = page.locator('aside[aria-label="ประกาศจากทีม"]');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText(/ระบบไม่พร้อมใช้งานชั่วคราว/);

    // Desktop header search input is disabled during outage
    const searchInput = page.locator('header input[type="search"]').first();
    await expect(searchInput).toBeDisabled();

    // Cached category links in sidebar still point directly to /c/[slug]
    const catLink = page
      .locator('aside[aria-label="ตัวกรองประกาศ"] a')
      .filter({ hasText: itemBooks.categoryNameTh })
      .first();
    await expect(catLink).toHaveAttribute(
      "href",
      `/c/${encodeURIComponent(itemBooks.categorySlug)}`,
    );
  });
});
