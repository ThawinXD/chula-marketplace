import { expect, test } from "@playwright/test";
import { E2EDbHarness, type SeededListing, type SeededUser } from "./helpers/db-harness";

test.describe("01 — Browse, search, listing detail, report & outage fallback", () => {
  const harness = new E2EDbHarness();
  let seller: SeededUser;
  let buyer: SeededUser;
  let buyerToken: string;
  let itemBooks: SeededListing;
  let itemDormB: SeededListing;
  let cat1ShortName: string;
  let dorm1ShortName: string;
  const uniqueToken = `E2EQ${Date.now().toString(36).toUpperCase()}`;

  test.beforeAll(async () => {
    const lookups = await harness.getLookups();
    const cat1 = lookups.categories[0]!;
    const cat2 = lookups.categories[1] ?? cat1;
    const dorm1 = lookups.dorms[0]!;
    const dorm2 = lookups.dorms[1] ?? dorm1;
    cat1ShortName = cat1.short_name_th;
    dorm1ShortName = dorm1.short_name_th;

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
    // 1. Guest view: contact is hidden behind guest sign-in CTA, no raw seller email or handle leaked
    await page.goto(`/items/${itemBooks.id}`);
    await expect(page.getByRole("heading", { name: itemBooks.title })).toBeVisible();
    await expect(
      page.getByText(/เข้าสู่ระบบด้วยบัญชี Google เพื่อดู LINE.*ไม่ต้องตั้งรหัสผ่าน/),
    ).toBeVisible();
    await expect(page.locator("body")).not.toContainText(seller.email);
    await expect(page.locator("body")).not.toContainText("e2e_seller_line_01");
    await expect(
      page.getByRole("link", { name: "ลงชื่อเข้าใช้ด้วย Google" }).first(),
    ).toHaveAttribute("href", new RegExp(`/api/auth/google/start`));

    // 2. Signed-in buyer view: reveal seller contact
    await harness.authenticateContext(context, buyerToken);
    await page.goto(`/items/${itemBooks.id}`);
    const revealBtn = page.getByRole("button", { name: "ดูช่องทางติดต่อ" }).first();
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();
    const lineContactLink = page.getByRole("link", { name: /LINE/ });
    await expect(lineContactLink).toBeVisible();
    await expect(lineContactLink).toHaveAttribute("href", "e2e_seller_line_01");
    await expect(page.getByText(/วันนี้ดูช่องทางติดต่อได้อีก 29 ครั้ง/).first()).toBeVisible();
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
        body: JSON.stringify({ status: "down", announcement: null }),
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

  test("clears search via clear button and empty Enter, and updates category counts when filtering by dorm", async ({
    page,
  }) => {
    // 1. Search from desktop header -> clear using X button -> URL and input clear cleanly
    await page.goto("/", { waitUntil: "networkidle" });
    const searchInput = page.getByRole("banner").getByRole("combobox", { name: "ค้นหาประกาศ" });
    const clearSearchBtn = page.getByRole("banner").getByRole("button", { name: "ล้างคำค้นหา" });
    await searchInput.fill(uniqueToken);
    await searchInput.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/search\\?q=${encodeURIComponent(uniqueToken)}`));
    await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();
    await expect(searchInput).toHaveValue(uniqueToken);

    await clearSearchBtn.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(searchInput).toHaveValue("");

    // 2. Search again -> clear text and submit with Enter -> URL leaves /search and word stays cleared
    await searchInput.fill(uniqueToken);
    await searchInput.press("Enter");
    await expect(page).toHaveURL(new RegExp(`/search\\?q=${encodeURIComponent(uniqueToken)}`));
    await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();

    await searchInput.fill("");
    await searchInput.press("Enter");
    await expect(page).toHaveURL(/\/$/);
    await expect(searchInput).toHaveValue("");

    // 3. Clearing search while a dorm filter is active keeps the dorm filter and drops ?q=
    if (itemBooks.dormSlug) {
      await page.goto(
        `/search?q=${encodeURIComponent(uniqueToken)}&dorm=${encodeURIComponent(itemBooks.dormSlug)}`,
        { waitUntil: "networkidle" },
      );
      await expect(searchInput).toHaveValue(uniqueToken);
      await clearSearchBtn.click();
      await expect(page).toHaveURL(
        new RegExp(`/browse\\?dorm=${encodeURIComponent(itemBooks.dormSlug)}$`),
      );
      await expect(searchInput).toHaveValue("");
    }

    // 4. Selecting a dorm on /browse updates sidebar category counts from the live API
    await page.goto("/browse");
    const sidebar = page.locator('aside[aria-label="ตัวกรองประกาศ"]');
    const allCategoriesLink = sidebar.locator("section").first().locator("a").first();
    const readCount = async (link: ReturnType<typeof sidebar.locator>) => {
      const text = await link.locator("span").nth(1).innerText();
      return Number.parseInt(text.replace(/,/g, "").trim(), 10);
    };

    const allTotalCount = await readCount(allCategoriesLink);
    const cat2Link = sidebar
      .locator("section")
      .first()
      .locator("a")
      .filter({ hasText: itemDormB.categoryNameTh });
    const allCat2Count = await readCount(cat2Link);

    if (itemBooks.dormNameTh && itemBooks.dormSlug && itemBooks.dormSlug !== itemDormB.dormSlug) {
      await sidebar
        .locator('ul[aria-label="ตึก"]')
        .getByRole("link", { name: itemBooks.dormNameTh, exact: true })
        .click();
      await expect(page).toHaveURL(
        new RegExp(`/browse\\?dorm=${encodeURIComponent(itemBooks.dormSlug)}$`),
      );
      await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();
      await expect(page.getByRole("link", { name: new RegExp(itemDormB.title) })).toHaveCount(0);

      const dormTotalCount = await readCount(allCategoriesLink);
      expect(dormTotalCount).toBeLessThan(allTotalCount);

      if (itemBooks.categoryId !== itemDormB.categoryId) {
        const dormCat2Count = await readCount(cat2Link);
        expect(dormCat2Count).toBeLessThan(allCat2Count);
      }
    }
  });

  test("exercises mobile filter sheet, contact bottom sheet, and 2-step report sheet at 390px", async ({
    context,
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    // 1. Mobile FilterSheet on /browse applies selected category & dorm chips
    await page.goto("/browse");
    const filterBtn = page.getByRole("button", { name: /^ตัวกรอง/ }).first();
    await expect(filterBtn).toBeVisible();
    await filterBtn.click();

    const filterSheet = page.getByRole("dialog", { name: "ตัวกรอง" });
    await expect(filterSheet).toBeVisible();
    await filterSheet.getByRole("button", { name: cat1ShortName, exact: true }).click();
    await filterSheet.getByRole("button", { name: dorm1ShortName, exact: true }).click();
    await filterSheet.getByRole("button", { name: "ดูประกาศ" }).click();

    await expect(filterSheet).toHaveCount(0);
    await expect(page).toHaveURL(
      new RegExp(`/browse\\?category=${encodeURIComponent(itemBooks.categorySlug)}`),
    );
    await expect(page.getByRole("link", { name: new RegExp(itemBooks.title) })).toBeVisible();

    // 2. Mobile contact reveal opens a bottom sheet & reopens cleanly without a second reveal
    const mobileBuyer = await harness.createUser({
      publicName: "ซื้อมือถือ ทด.",
      displayName: "ผู้ซื้อมือถือ ทดสอบ",
    });
    const mobileBuyerToken = (await harness.createSession(mobileBuyer.id)).rawToken;
    await harness.authenticateContext(context, mobileBuyerToken);

    await page.goto(`/items/${itemDormB.id}`, { waitUntil: "networkidle" });
    const revealBtn = page.locator("button:visible", { hasText: "ดูช่องทางติดต่อ" }).first();
    await expect(revealBtn).toBeVisible();
    await revealBtn.click();

    const contactsSheet = page.getByRole("dialog", { name: "ช่องทางติดต่อผู้ขาย" });
    await expect(contactsSheet).toBeVisible();
    const igLink = contactsSheet.getByRole("link", { name: /Instagram/ });
    await expect(igLink).toBeVisible();
    await expect(igLink).toHaveAttribute("href", "e2e_seller_ig");
    await page.keyboard.press("Escape");
    await expect(contactsSheet).toHaveCount(0);

    // Reopening from the sticky bottom bar opens the same sheet directly
    await revealBtn.click();
    await expect(contactsSheet).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(contactsSheet).toHaveCount(0);

    // 3. Mobile 2-step ReportFlow sheet completes report and updates inline footer confirmation
    await page.getByRole("button", { name: "รายงานประกาศนี้" }).click();
    const reportSheet = page.getByRole("dialog", { name: "รายงานประกาศ" });
    await expect(reportSheet).toBeVisible();
    await expect(reportSheet.getByText("ขั้นที่ 1 จาก 2 · เลือกเหตุผลที่ตรงที่สุด")).toBeVisible();
    await reportSheet.locator('label input[type="radio"]').first().check({ force: true });
    await reportSheet.getByRole("button", { name: "ถัดไป" }).click();

    await expect(reportSheet.getByText("ขั้นที่ 2 จาก 2 · รายละเอียด")).toBeVisible();
    await reportSheet.locator("textarea").fill("ทดสอบรายงานจากมือถือ 2 ขั้น");
    await reportSheet.getByRole("button", { name: "ส่งรายงาน" }).click();

    const submittedSheet = page.getByRole("dialog", { name: "ส่งรายงานแล้ว ขอบคุณ" });
    await expect(submittedSheet).toBeVisible();
    await submittedSheet.getByRole("button", { name: "กลับไปดูประกาศ" }).click();
    await expect(
      page.getByText("คุณรายงานประกาศนี้แล้ว · ผู้ดูแลกำลังตรวจสอบ"),
    ).toBeVisible();
  });
});
