import { expect, test } from "@playwright/test";
import { E2EDbHarness, type SeededUser } from "./helpers/db-harness";
import { generateTestPng } from "./helpers/png-gen";

test.describe("02 — Sell with large photo compression, session-expiry draft recovery & manage listings", () => {
  const harness = new E2EDbHarness();
  let seller: SeededUser;
  let sellerToken: string;
  let categoryName: string;
  let dormName: string;

  test.beforeAll(async () => {
    const lookups = await harness.getLookups();
    categoryName = lookups.categories[0]!.name_th;
    dormName = lookups.dorms[0]!.name_th;
    seller = await harness.createUser({
      publicName: "ผู้ขาย ทด.",
      displayName: "ผู้ขาย ทดสอบ E2E",
    });
    sellerToken = (await harness.createSession(seller.id)).rawToken;
  });

  test.afterAll(async () => {
    await harness.cleanup();
    await harness.close();
  });

  test("uploads a >3 MB photo (compressed client-side to <=3 MB), publishes listing, then edits and marks sold", async ({
    context,
    page,
  }) => {
    await harness.authenticateContext(context, sellerToken);

    // Track presigned S3 POST size to prove client-side prepare-image shrank >3 MB PNG to <=3 MB WebP/JPEG
    let uploadedBytes = 0;
    let uploadedMime = "";
    const uploadDonePromise = page.waitForResponse(
      (res) => res.request().method() === "POST" && res.url().includes(":3900"),
      { timeout: 25_000 },
    );
    await page.route("**:3900/**", async (route) => {
      const req = route.request();
      if (req.method() === "POST") {
        const postBuf = req.postDataBuffer();
        const headerLen = Number(req.headers()["content-length"] ?? "0");
        uploadedBytes = postBuf ? postBuf.length : headerLen;
        if (postBuf) {
          const headText = postBuf.subarray(0, 2048).toString("utf8");
          const ctMatch = headText.match(/Content-Type:\s*(image\/[a-z]+)/i);
          if (ctMatch?.[1]) uploadedMime = ctMatch[1].toLowerCase();
        }
      }
      await route.continue();
    });

    await page.goto("/sell", { waitUntil: "networkidle" });
    await expect(page.getByRole("heading", { name: "ข้อมูลสินค้า" })).toBeVisible();

    // Generate a genuine >3.5 MB uncompressed valid PNG (1200x1000x3 = 3.6 MB)
    const largePng = generateTestPng(1200, 1000, { uncompressed: true });
    expect(largePng.length).toBeGreaterThan(3 * 1024 * 1024);

    const fileInput = page.getByLabel("เลือกรูปสินค้า");
    await fileInput.setInputFiles({
      name: "large-camera-photo.png",
      mimeType: "image/png",
      buffer: largePng,
    });

    // Wait for S3 presigned POST to finish and verify compressed size <= 3 MB
    const uploadRes = await uploadDonePromise;
    expect(uploadRes.status()).toBeGreaterThanOrEqual(200);
    expect(uploadRes.status()).toBeLessThan(300);
    await expect(page.getByTestId("photo-tile")).toHaveCount(1, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "ลบรูปที่ 1" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText("รูปหลัก", { exact: true }).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/กำลังย่อรูป|%/)).toHaveCount(0, { timeout: 20_000 });
    expect(uploadedBytes).toBeGreaterThan(0);
    expect(uploadedBytes).toBeLessThanOrEqual(3 * 1024 * 1024);
    if (uploadedMime) {
      expect(["image/webp", "image/jpeg"]).toContain(uploadedMime);
    }

    const publishedTitle = `เก้าอี้ทำงาน E2E ${Date.now().toString(36)}`;
    await page.locator("#input-title").fill(publishedTitle);
    await page.locator("#input-price").fill("790");

    // Pick category via custom Select
    await page.locator("#input-category").click();
    await page.getByRole("option", { name: categoryName }).getByRole("button").click();

    // Pick dorm via custom Select
    await page.locator("#input-dorm").click();
    await page.getByRole("option", { name: dormName }).getByRole("button").click();

    await page.locator("#input-description").fill("เก้าอี้สภาพดี นั่งสบาย นัดรับใต้ตึกได้");
    await page.locator("#input-line").fill("e2e_chair_seller");
    await page.locator("#contact-visibility-ack").check({ force: true });

    await page.getByRole("button", { name: "ลงประกาศ" }).click();

    // Published success panel appears in-place with link to the new item
    const viewListingLink = page.getByRole("link", { name: /ดูประกาศ/ });
    await expect(viewListingLink).toBeVisible({ timeout: 20_000 });
    const itemHref = await viewListingLink.getAttribute("href");
    expect(itemHref).toMatch(/^\/items\/[0-9a-f-]+$/);
    const createdId = itemHref!.replace("/items/", "");
    harness.trackItemId(createdId);

    // Verify new listing renders with its uploaded image
    await viewListingLink.click();
    await expect(page.getByRole("heading", { name: publishedTitle })).toBeVisible();

    // Edit listing via /me/listings -> แก้ไข
    await page.goto("/me/listings");
    const card = page.locator("article", { hasText: publishedTitle });
    await expect(card).toBeVisible();
    await card.getByRole("link", { name: "แก้ไข" }).click();
    await expect(page).toHaveURL(new RegExp(`/items/${createdId}/edit`));

    const editedTitle = `${publishedTitle} (ปรับราคา)`;
    await page.locator("#input-title").fill(editedTitle);
    await page.locator("#input-price").fill("650");
    await page.getByRole("button", { name: "บันทึกการแก้ไข" }).click();
    await expect(page).toHaveURL(new RegExp(`/items/${createdId}$`), { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: editedTitle })).toBeVisible();

    // Mark sold from /me/listings
    await page.goto("/me/listings");
    const editedCard = page.locator("article", { hasText: editedTitle });
    await editedCard.getByRole("button", { name: "ขายแล้ว" }).click();
    const confirmDialog = page.getByRole("alertdialog", { name: /ทำเครื่องหมายว่าขายแล้ว/ });
    await expect(confirmDialog).toBeVisible();
    await confirmDialog.getByRole("button", { name: "ขายแล้ว" }).click();

    await expect(page.locator("article", { hasText: editedTitle })).toHaveCount(0);
    await page.goto("/me/listings?tab=ended");
    await expect(
      page.getByRole("region", { name: /ขายแล้ว/ }).getByRole("listitem").filter({ hasText: editedTitle }),
    ).toBeVisible();
  });

  test("renews an expired grace-period listing back to live", async ({ context, page }) => {
    const freshToken = (await harness.createSession(seller.id)).rawToken;
    await harness.authenticateContext(context, freshToken);

    const graceItem = await harness.seedListing({
      sellerId: seller.id,
      title: `หนังสือหมดอายุรอต่อ E2E ${Date.now().toString(36)}`,
      priceThb: 150,
      expiresInDays: -2, // 2 days past expiry -> GRACE phase (7-day window)
      indexInSearch: false,
    });

    await page.goto("/me/listings?tab=expired");
    const graceCard = page.locator("article", { hasText: graceItem.title });
    await expect(graceCard).toBeVisible();
    await graceCard.getByRole("button", { name: "ต่ออายุ 14 วัน" }).click();

    await expect(page.locator("article", { hasText: graceItem.title })).toHaveCount(0);
    await page.goto("/me/listings?tab=live");
    await expect(page.locator("article", { hasText: graceItem.title })).toBeVisible();
  });

  test("preserves sell form draft in sessionStorage on 401 session expiry and restores after re-login", async ({
    context,
    page,
  }) => {
    const draftSeller = await harness.createUser({
      publicName: "ร่าง ทด.",
      displayName: "ผู้ขายทดสอบร่าง",
    });
    const firstSession = await harness.createSession(draftSeller.id);
    await harness.authenticateContext(context, firstSession.rawToken);

    await page.goto("/sell", { waitUntil: "networkidle" });
    const smallPng = generateTestPng(400, 400);
    await page.getByLabel("เลือกรูปสินค้า").setInputFiles({
      name: "draft-photo.png",
      mimeType: "image/png",
      buffer: smallPng,
    });
    await expect(page.getByTestId("photo-tile")).toHaveCount(1, { timeout: 20_000 });
    await expect(page.getByRole("button", { name: "ลบรูปที่ 1" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/กำลังย่อรูป|%/)).toHaveCount(0, { timeout: 20_000 });

    const draftTitle = "ลิ้นชักพลาสติก 3 ชั้น (ทดสอบกู้คืนร่าง)";
    await page.locator("#input-title").fill(draftTitle);
    await page.locator("#input-price").fill("220");
    await page.locator("#input-category").click();
    await page.getByRole("option", { name: categoryName }).getByRole("button").click();
    await page.locator("#input-description").fill("ข้อมูลร่างต้องไม่หายเมื่อเซสชันหมดอายุ");
    await page.locator("#input-line").fill("draft_line_id");
    await page.locator("#contact-visibility-ack").check({ force: true });

    // Revoke session right before submitting -> 401 clears session cookies and prompts re-login
    // (either via in-place session-expired sheet or redirect to /login?next=/sell) while keeping draft in sessionStorage.
    await harness.revokeUserSessions(draftSeller.id);
    await page.getByRole("button", { name: "ลงประกาศ" }).click();

    await expect(page.locator('a[href*="/api/auth/google/start?next=%2Fsell"]')).toBeVisible({
      timeout: 15_000,
    });

    // Re-authenticate with a fresh session for the same user & return to /sell
    const newSession = await harness.createSession(draftSeller.id);
    await harness.authenticateContext(context, newSession.rawToken);
    await page.goto("/sell", { waitUntil: "networkidle" });

    // Verify form recovered draft values from sessionStorage (filter to active visible form)
    await expect(page.locator("#input-title:visible")).toHaveValue(draftTitle);
    await expect(page.locator("#input-price:visible")).toHaveValue("220");
    await expect(page.locator("#input-description:visible")).toHaveValue(
      "ข้อมูลร่างต้องไม่หายเมื่อเซสชันหมดอายุ",
    );
    await expect(page.locator("#input-line:visible")).toHaveValue("draft_line_id");
  });
});
