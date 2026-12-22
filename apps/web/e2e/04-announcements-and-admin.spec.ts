import { expect, test } from "@playwright/test";
import { E2EDbHarness, type SeededListing, type SeededUser } from "./helpers/db-harness";

test.describe("04 — Announcement banner lifecycle, non-admin 404 gate & admin console workflows", () => {
  const harness = new E2EDbHarness();
  let admin: SeededUser;
  let adminToken: string;
  let regularUser: SeededUser;
  let regularToken: string;
  let reportedItem: SeededListing;
  let takedownItem: SeededListing;

  test.beforeAll(async () => {
    await harness.suspendPreExistingAnnouncements();

    admin = await harness.createUser({
      role: "ADMIN",
      publicName: "แอดมิน ทด.",
      displayName: "ผู้ดูแลระบบ E2E",
    });
    adminToken = (await harness.createSession(admin.id)).rawToken;

    regularUser = await harness.createUser({
      role: "USER",
      publicName: "นิสิตทั่วไป ทด.",
      displayName: "นิสิตทั่วไป E2E",
    });
    regularToken = (await harness.createSession(regularUser.id)).rawToken;

    reportedItem = await harness.seedListing({
      sellerId: regularUser.id,
      title: `สินค้ารายงานแอดมิน E2E ${Date.now().toString(36)}`,
      priceThb: 300,
    });

    takedownItem = await harness.seedListing({
      sellerId: regularUser.id,
      title: `สินค้าคำขอลบเนื้อหา E2E ${Date.now().toString(36)}`,
      priceThb: 500,
    });

    // Seed an open report for /admin/reports
    await harness.pool.query(
      `INSERT INTO reports (item_id, reporter_id, reason, details, counts_toward_autohide, status)
       VALUES ($1, $2, 'SPAM', 'ทดสอบรายงานในคิวแอดมิน E2E', true, 'OPEN')`,
      [reportedItem.id, admin.id],
    );
  });

  test.afterAll(async () => {
    await harness.cleanup();
    await harness.close();
  });

  test("returns 404 gate for non-admin users across /admin routes", async ({ context, page }) => {
    await harness.authenticateContext(context, regularToken);

    for (const path of ["/admin", "/admin/reports", "/admin/takedowns", "/admin/logs"]) {
      const res = await page.goto(path);
      // Streaming Suspense layouts may flush 200 before calling notFound(), which streams
      // Next.js's not-found UI + noindex metadata; in both 404 and streamed 404 cases, the
      // 404 page renders and zero admin navigation or data is exposed.
      expect([200, 404], path).toContain(res?.status());
      await expect(page.getByRole("heading", { name: /ไม่พบหน้า|404/ }).first()).toBeVisible();
      await expect(page.getByText("แจ้งข่าวทั้งเว็บ")).toHaveCount(0);
      await expect(page.getByText("บันทึกคำขอลบเนื้อหา")).toHaveCount(0);
    }
  });

  test("runs admin workflows: reports, items legal hold, takedowns PII check + decide, and audit logs", async ({
    context,
    page,
  }) => {
    await harness.authenticateContext(context, adminToken);

    // 1. Reports queue: inspect and remove reported listing
    await page.goto("/admin/reports");
    await expect(page.getByText(reportedItem.title).first()).toBeVisible();
    await page.getByText(reportedItem.title).first().click();
    await page.getByRole("button", { name: "ลบประกาศ", exact: true }).click();
    const removeDialog = page.getByRole("dialog", { name: "ลบประกาศนี้?" });
    await expect(removeDialog).toBeVisible();
    await removeDialog.getByRole("button", { name: "ลบประกาศ", exact: true }).click();
    await expect(page.getByText(/ลบประกาศแล้ว/)).toBeVisible({ timeout: 15_000 });

    // 2. Items lookup + legal hold
    await page.goto("/admin/items");
    const searchInput = page.getByLabel("ค้นหาชื่อประกาศหรือรหัสประกาศ");
    await searchInput.fill(takedownItem.id);
    await searchInput.press("Enter");
    await expect(page.getByText(takedownItem.title).first()).toBeVisible({ timeout: 15_000 });
    await page.getByText(takedownItem.title).first().click();
    await page.getByRole("button", { name: "ระงับไว้เป็นหลักฐาน" }).click();
    const holdDialog = page.getByRole("dialog", { name: "ระงับไว้เป็นหลักฐาน?" });
    await expect(holdDialog).toBeVisible();
    await holdDialog.getByRole("combobox", { name: /เหตุผลที่ระงับ/ }).click();
    await page.getByRole("option").first().getByRole("button").click();
    await holdDialog.getByRole("button", { name: "ระงับไว้", exact: true }).click();
    await expect(page.getByText("ระงับประกาศแล้ว")).toBeVisible({ timeout: 15_000 });

    // 3. Takedowns: PII check on reference -> record clean request -> reject
    await page.goto("/admin/takedowns");
    await page.getByRole("button", { name: "บันทึกคำขอ" }).click();
    const recordDialog = page.getByRole("dialog", { name: "บันทึกคำขอลบเนื้อหา" });
    await expect(recordDialog).toBeVisible();
    await recordDialog.getByLabel("ลิงก์หรือรหัสประกาศ").fill(takedownItem.id);
    await expect(recordDialog.getByText(takedownItem.title)).toBeVisible({ timeout: 15_000 });

    // Reference containing an email must be blocked by client PII validator
    await recordDialog.getByLabel("เลขอ้างอิง").fill("ติดต่อกลับที่ user@example.com");
    await recordDialog.getByRole("button", { name: "บันทึกคำขอ" }).click();
    await expect(recordDialog.getByRole("alert")).toBeVisible();

    // Replace with clean non-PII reference and save
    await recordDialog.getByLabel("เลขอ้างอิง").fill("หนังสือ ก. 102/2569 ลงวันที่ 15 ธ.ค.");
    await recordDialog.getByRole("button", { name: "บันทึกคำขอ" }).click();
    await expect(page.getByText(/บันทึกคำขอ TD-/)).toBeVisible({ timeout: 15_000 });

    // Reject the pending takedown
    await page.getByRole("button", { name: "ปฏิเสธคำขอ" }).first().click();
    const rejectDialog = page.getByRole("dialog", { name: /ปฏิเสธคำขอ TD-/ });
    await expect(rejectDialog).toBeVisible();
    await rejectDialog.getByRole("button", { name: "ปฏิเสธคำขอ" }).click();
    await expect(page.getByText(/ปฏิเสธคำขอ TD-/)).toBeVisible({ timeout: 15_000 });

    // 4. Users console: admin accounts are labeled and cannot be banned, while regular users can
    await page.goto("/admin/users");
    const userSearch = page.getByLabel("ค้นหาชื่อหรือรหัสผู้ใช้");
    await userSearch.fill(admin.id);
    await userSearch.press("Enter");
    await expect(page.getByText("บัญชีผู้ดูแลระบบไม่สามารถถูกแบนได้")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "แบนผู้ใช้" })).toHaveCount(0);

    await userSearch.fill(regularUser.id);
    await userSearch.press("Enter");
    await expect(page.getByRole("button", { name: "แบนผู้ใช้" })).toBeVisible({ timeout: 15_000 });

    // 5. Audit logs: require purpose, display rows, and verify no export button exists
    await page.goto("/admin/logs");
    await page.getByRole("combobox", { name: /วัตถุประสงค์/ }).click();
    await page.getByRole("option").first().getByRole("button").click();
    await page.getByRole("button", { name: "ค้นหา" }).click();
    await expect(page.getByText(/ADMIN_LOG_ACCESSED/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: /ส่งออก|ดาวน์โหลด|Export/i })).toHaveCount(0);
  });

  test("creates announcement banner, dismisses it on home, and confirms replacement banner reappears", async ({
    context,
    page,
  }) => {
    await harness.authenticateContext(context, adminToken);

    const msg1 = `ประกาศทดสอบ E2E ฉบับที่ 1 (${Date.now().toString(36)})`;
    const msg2 = `ประกาศทดสอบ E2E ฉบับที่ 2 แทนที่ (${Date.now().toString(36)})`;

    // 1. Create announcement #1 via /admin/announcements
    await page.goto("/admin/announcements");
    await page.getByRole("button", { name: "สร้างข้อความ" }).click();
    const dlg1 = page.getByRole("dialog");
    await expect(dlg1).toBeVisible();
    await dlg1.getByRole("textbox", { name: /^ข้อความ/ }).fill(msg1);
    await dlg1.getByRole("button", { name: "เผยแพร่ตอนนี้" }).click();
    await expect(dlg1).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText(msg1).first()).toBeVisible({ timeout: 15_000 });

    // 2. Verify banner shows on /, dismiss it, reload and confirm it stays dismissed
    await page.goto("/");
    const banner = page.locator('aside[aria-label="ประกาศจากทีม"]');
    await expect(banner).toContainText(msg1, { timeout: 15_000 });
    await banner.getByRole("button", { name: "ปิดประกาศ" }).click();
    await expect(banner).toHaveCount(0);

    await page.reload();
    await expect(page.locator('aside[aria-label="ประกาศจากทีม"]')).toHaveCount(0);

    // 3. Stop announcement #1 and publish replacement announcement #2
    await page.goto("/admin/announcements");
    await page.getByRole("button", { name: "หยุดแสดงตอนนี้" }).first().click();
    const stopConfirm = page.getByRole("alertdialog", { name: "หยุดแสดงข้อความนี้ทันที?" });
    await expect(stopConfirm).toBeVisible();
    await stopConfirm.getByRole("button", { name: "หยุดแสดงตอนนี้" }).click();
    await expect(page.getByText("หยุดแสดงข้อความแล้ว")).toBeVisible({ timeout: 15_000 });

    await page.getByRole("button", { name: "สร้างข้อความ" }).click();
    const dlg2 = page.getByRole("dialog");
    await expect(dlg2).toBeVisible();
    await dlg2.getByRole("textbox", { name: /^ข้อความ/ }).fill(msg2);
    await dlg2.getByRole("button", { name: "เผยแพร่ตอนนี้" }).click();
    await expect(dlg2).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText(msg2).first()).toBeVisible({ timeout: 15_000 });

    // 4. Reload / and verify replacement announcement #2 reappears despite #1 being dismissed!
    await page.goto("/");
    const newBanner = page.locator('aside[aria-label="ประกาศจากทีม"]');
    await expect(newBanner).toContainText(msg2, { timeout: 15_000 });
  });
});
