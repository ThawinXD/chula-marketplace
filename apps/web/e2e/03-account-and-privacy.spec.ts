import { expect, test } from "@playwright/test";
import { E2EDbHarness, type SeededUser } from "./helpers/db-harness";
import { generateTestPng } from "./helpers/png-gen";

test.describe("03 — Profile edit + avatar crop, PDPA export, re-auth & account erasure", () => {
  const harness = new E2EDbHarness();
  let user: SeededUser;
  let dormName: string;

  test.beforeAll(async () => {
    const lookups = await harness.getLookups();
    dormName = lookups.dorms[0]!.name_th;
    user = await harness.createUser({
      publicName: "โปรไฟล์ ทด.",
      displayName: "โปรไฟล์ ทดสอบ",
    });
  });

  test.afterAll(async () => {
    await harness.cleanup();
    await harness.close();
  });

  test("updates display name, default dorm, saved contact, and crops + uploads avatar", async ({
    context,
    page,
  }) => {
    const { rawToken } = await harness.createSession(user.id);
    await harness.authenticateContext(context, rawToken);

    await page.goto("/me/profile");
    await expect(page.getByRole("heading", { name: "โปรไฟล์ที่ผู้ซื้อเห็น" })).toBeVisible();

    // Upload avatar and confirm crop in AvatarCropper modal
    const avatarPng = generateTestPng(600, 600);
    await page.locator('input[type="file"]').first().setInputFiles({
      name: "avatar.png",
      mimeType: "image/png",
      buffer: avatarPng,
    });

    const cropDialog = page.getByRole("dialog", { name: "ปรับรูปโปรไฟล์" });
    await expect(cropDialog).toBeVisible();
    await cropDialog.getByRole("button", { name: "ใช้รูปนี้" }).click();
    await expect(cropDialog).toHaveCount(0);

    // Update custom display name, default dorm, and LINE contact
    await page.getByLabel("ชื่อที่แสดง").fill("พี่ทดสอบหอใน");
    await page.getByRole("combobox", { name: /หอพักของฉัน/ }).click();
    await page.getByRole("option", { name: dormName }).getByRole("button").click();
    await page.getByLabel("LINE ID").fill("profile_e2e_line");

    await page.getByRole("button", { name: "บันทึก", exact: true }).click();
    await expect(page.getByText("บันทึกโปรไฟล์แล้ว")).toBeVisible({ timeout: 20_000 });

    // Reload and verify persisted values & avatar image URL
    await page.reload();
    await expect(page.getByLabel("ชื่อที่แสดง")).toHaveValue("พี่ทดสอบหอใน");
    await expect(page.getByLabel("LINE ID")).toHaveValue("https://line.me/ti/p/~profile_e2e_line");
    await expect(page.locator('img[src*="/avatars/"]').first()).toBeVisible();
  });

  test("downloads PDPA JSON export, enforces recent re-auth on erasure, then deletes account to /account-deleted", async ({
    context,
    page,
  }) => {
    const erasable = await harness.createUser({
      publicName: "ลบบัญชี ทด.",
      displayName: "ผู้ใช้ทดสอบลบบัญชี",
    });

    // 1. Create an aged session (30 minutes old > 10-minute recent-login window)
    const oldSession = await harness.createSession(erasable.id, { ageMinutes: 30 });
    await harness.authenticateContext(context, oldSession.rawToken);

    await page.goto("/me/privacy");
    await expect(page.getByRole("heading", { name: "ดาวน์โหลดข้อมูลของฉัน" })).toBeVisible();

    // Download My Data JSON export
    const exportResponsePromise = page.waitForResponse(
      (res) => res.url().includes("/api/me/export") && res.request().method() === "GET",
    );
    await page.getByRole("button", { name: "ดาวน์โหลด JSON" }).click();
    const exportRes = await exportResponsePromise;
    expect(exportRes.status()).toBe(200);
    expect(exportRes.headers()["content-type"]).toContain("application/json");
    const exportData = (await exportRes.json()) as {
      generatedAt?: string;
      profile?: { email?: string };
      listings?: unknown[];
      acknowledgementsAndConsents?: unknown[];
      sessions?: unknown[];
    };
    expect(exportData.generatedAt).toBeTruthy();
    expect(exportData.profile?.email).toBe(erasable.email);
    expect(Array.isArray(exportData.listings)).toBe(true);
    expect(Array.isArray(exportData.acknowledgementsAndConsents)).toBe(true);
    expect(Array.isArray(exportData.sessions)).toBe(true);

    // 2. Attempt erasure with aged session -> triggers REAUTH_REQUIRED sheet
    await page.getByRole("button", { name: "ลบบัญชี..." }).click();
    const deleteModal = page.getByRole("dialog", { name: "ลบบัญชีถาวร?" });
    await expect(deleteModal).toBeVisible();
    await deleteModal.getByPlaceholder("DELETE MY ACCOUNT").fill("DELETE MY ACCOUNT");
    await deleteModal.getByRole("button", { name: "ลบบัญชีถาวร" }).click();

    // Re-authentication sheet opens instead of deleting
    await expect(
      page.getByRole("heading", { name: "เข้าสู่ระบบอีกครั้งเพื่อยืนยัน" }),
    ).toBeVisible();
    await expect(page.locator('a[href*="/api/auth/google/start?reauth=1"]')).toBeVisible();

    // 3. Mint a fresh session (simulating completed Google re-auth) & complete erasure
    const freshSession = await harness.createSession(erasable.id, { ageMinutes: 0 });
    await harness.authenticateContext(context, freshSession.rawToken);
    await page.goto("/me/privacy");

    await page.getByRole("button", { name: "ลบบัญชี..." }).click();
    const freshDeleteModal = page.getByRole("dialog", { name: "ลบบัญชีถาวร?" });
    await freshDeleteModal.getByPlaceholder("DELETE MY ACCOUNT").fill("DELETE MY ACCOUNT");
    await freshDeleteModal.getByRole("button", { name: "ลบบัญชีถาวร" }).click();

    await expect(page).toHaveURL(/\/account-deleted$/, { timeout: 20_000 });
    await expect(page.getByText(/ลบบัญชี.*แล้ว|ลบบัญชีเรียบร้อย/).first()).toBeVisible();

    // Both session cookies are cleared
    const cookies = await context.cookies();
    const sessionCookie = cookies.find((c) => c.name === "__Host-session" && c.value !== "");
    const hintCookie = cookies.find((c) => c.name === "__Host-signed-in" && c.value !== "");
    expect(sessionCookie).toBeUndefined();
    expect(hintCookie).toBeUndefined();
  });
});
