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
    await page.getByRole("button", { name: "ลบบัญชี…" }).click();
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

    await page.getByRole("button", { name: "ลบบัญชี…" }).click();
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

  test("requires /welcome policy acknowledgement and redirects back to target route", async ({
    context,
    page,
  }) => {
    const unacked = await harness.createUser({
      publicName: "รับทราบ ทด.",
      displayName: "นิสิตรอรับทราบ",
      withPolicyAck: false,
    });
    const { rawToken } = await harness.createSession(unacked.id);
    await harness.authenticateContext(context, rawToken);

    await page.goto("/sell");
    await expect(page).toHaveURL(/\/welcome\?next=%2Fsell$/);
    await page.waitForLoadState("networkidle");

    const submitBtn = page.getByRole("button", { name: "รับทราบและเริ่มใช้งาน" });
    await expect(submitBtn).toBeDisabled();

    await page.getByRole("checkbox", { name: /ข้อกำหนดการใช้งาน/ }).check({ force: true });
    await expect(submitBtn).toBeDisabled();
    await page.getByRole("checkbox", { name: /ประกาศความเป็นส่วนตัว/ }).check({ force: true });
    await expect(submitBtn).toBeEnabled();

    await submitBtn.click();
    await expect(page).toHaveURL(/\/sell$/, { timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "ข้อมูลสินค้า" })).toBeVisible();
  });

  test("manages active sessions on /me/sessions, revokes another session, and clears auth on logout", async ({
    browser,
    context,
    page,
    baseURL,
  }) => {
    const multiUser = await harness.createUser({
      publicName: "อุปกรณ์ ทด.",
      displayName: "ผู้ใช้หลายอุปกรณ์",
    });
    const otherSession = await harness.createSession(multiUser.id, { ageMinutes: 5 });
    const currentSession = await harness.createSession(multiUser.id, { ageMinutes: 0 });
    await harness.authenticateContext(context, currentSession.rawToken);

    await page.goto("/me/sessions");
    await expect(page.getByRole("heading", { name: "อุปกรณ์ที่เข้าสู่ระบบ" })).toBeVisible();
    await expect(page.getByTestId("session-card")).toHaveCount(2);
    await expect(page.getByText("อุปกรณ์นี้", { exact: true })).toHaveCount(1);

    await page.getByRole("button", { name: "ออกจากระบบอุปกรณ์นี้" }).click();
    await expect(page.getByText(/ออกจากระบบ .+ แล้ว/)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("session-card")).toHaveCount(1);

    // Revoked session is rejected by the backend / Web BFF
    const otherContext = await browser.newContext({ baseURL });
    try {
      await harness.authenticateContext(otherContext, otherSession.rawToken);
      const otherPage = await otherContext.newPage();
      const meRes = await otherPage.request.get("/api/me");
      expect(meRes.status()).toBe(401);
    } finally {
      await otherContext.close();
    }

    // Logging out from the account sidebar clears cookies and returns to guest header state
    await page
      .getByRole("navigation", { name: "เมนูบัญชี" })
      .getByRole("button", { name: "ออกจากระบบ" })
      .click();
    await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
    await expect(page.locator("header").getByRole("link", { name: "เข้าสู่ระบบ" })).toBeVisible();

    const cookies = await context.cookies();
    const sessionCookie = cookies.find((c) => c.name === "__Host-session" && c.value !== "");
    const hintCookie = cookies.find((c) => c.name === "__Host-signed-in" && c.value !== "");
    expect(sessionCookie).toBeUndefined();
    expect(hintCookie).toBeUndefined();
  });

  test("manages email preferences and changes notification email on /me/notifications", async ({
    context,
    page,
  }) => {
    const notifUser = await harness.createUser({
      publicName: "แจ้งเตือน ทด.",
      displayName: "ผู้ใช้ทดสอบการแจ้งเตือน",
    });
    const { rawToken } = await harness.createSession(notifUser.id);
    await harness.authenticateContext(context, rawToken);

    await page.goto("/me/profile");
    await page
      .getByRole("navigation", { name: "เมนูบัญชี" })
      .getByRole("link", { name: "การแจ้งเตือน" })
      .click();
    await expect(page).toHaveURL(/\/me\/notifications$/);
    await expect(page.getByRole("heading", { level: 1, name: "การแจ้งเตือน" })).toBeVisible();
    await page.getByRole("tab", { name: "ตั้งค่าอีเมล" }).click();
    await expect(page).toHaveURL(/\/me\/notifications\?tab=email$/);
    await expect(
      page.getByText("เลือกอีเมลที่ใช้รับการแจ้งเตือน และเรื่องที่อยากให้ส่ง"),
    ).toBeVisible();
    await expect(page.getByText(notifUser.email)).toBeVisible();
    await expect(page.getByText("(อีเมลบัญชี Google)")).toBeVisible();

    // 1. Toggle moderation email switch off, reload to confirm persistence, then toggle back on
    const expirySwitch = page.getByRole("switch", { name: "อีเมลเตือนประกาศหมดอายุ" });
    const moderationSwitch = page.getByRole("switch", { name: "อีเมลแจ้งผลการตรวจสอบประกาศ" });
    await expect(expirySwitch).toHaveAttribute("aria-checked", "true");
    await expect(moderationSwitch).toHaveAttribute("aria-checked", "true");

    await moderationSwitch.click();
    await expect(moderationSwitch).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText(/ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมล/)).toBeVisible();

    await page.reload();
    await expect(moderationSwitch).toHaveAttribute("aria-checked", "false");
    await expect(page.getByText(/ถ้าปิดไว้ คุณจะไม่รู้ทางอีเมล/)).toBeVisible();

    await moderationSwitch.click();
    await expect(moderationSwitch).toHaveAttribute("aria-checked", "true");

    // 2. Validate bad address, then request a verification code for a new address
    const shortId = notifUser.id.slice(0, 8);
    const newEmail = `e2e.alt.${shortId}@example.com`;
    await page.getByRole("button", { name: "เปลี่ยนอีเมล" }).click();
    const emailInput = page.getByLabel("อีเมลที่ต้องการรับการแจ้งเตือน");
    await emailInput.fill("bad-email@nodot");
    await page.getByRole("button", { name: "ส่งรหัสยืนยัน" }).click();
    await expect(page.getByText("รูปแบบอีเมลไม่ถูกต้อง")).toBeVisible();

    await emailInput.fill(newEmail);
    await page.getByRole("button", { name: "ส่งรหัสยืนยัน" }).click();
    await expect(
      page.getByText(`กำลังส่งรหัสไปที่ ${newEmail} ระหว่างนี้ยังส่งการแจ้งเตือนไปที่อีเมลเดิม`),
    ).toBeVisible();
    const verifyButton = page.getByRole("button", { name: "ยืนยัน" });
    await expect(verifyButton).toBeDisabled();
    await expect(page.getByRole("button", { name: /ส่งอีกครั้งได้ใน \d+ วินาที/ })).toBeDisabled();

    // 3. Submit wrong code, verify tries left, then reload mid-way
    const pending = await harness.getPendingNotificationEmailCode(notifUser.id);
    expect(pending).not.toBeNull();
    expect(pending!.email).toBe(newEmail);
    const wrongCode = pending!.code === "123465" ? "654321" : "123465";

    const codeInput = page.getByLabel("รหัสยืนยัน");
    await codeInput.fill(wrongCode);
    await expect(verifyButton).toBeEnabled();
    await verifyButton.click();
    await expect(
      page.getByText("รหัสไม่ถูกต้อง ใช้รหัสจากอีเมลล่าสุด เหลืออีก 4 ครั้ง"),
    ).toBeVisible();

    await page.reload();
    await expect(
      page.getByText(`กำลังส่งรหัสไปที่ ${newEmail} ระหว่างนี้ยังส่งการแจ้งเตือนไปที่อีเมลเดิม`),
    ).toBeVisible();

    // 4. Submit right code with space normalization and verify persistence across reload
    const spacedCode = `${pending!.code.slice(0, 3)} ${pending!.code.slice(3)}`;
    await page.getByLabel("รหัสยืนยัน").fill(spacedCode);
    await expect(page.getByLabel("รหัสยืนยัน")).toHaveValue(pending!.code);
    await page.getByRole("button", { name: "ยืนยัน" }).click();

    await expect(page.getByText("เปลี่ยนอีเมลรับการแจ้งเตือนแล้ว")).toBeVisible();
    await expect(page.getByText(newEmail)).toBeVisible();
    await expect(page.getByText("(อีเมลบัญชี Google)")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "กลับไปใช้อีเมล Google" })).toBeVisible();

    await page.reload();
    await expect(page.getByText(newEmail)).toBeVisible();
    await expect(page.getByRole("button", { name: "กลับไปใช้อีเมล Google" })).toBeVisible();

    // 5. Revert back to Google email and verify persistence across reload
    await page.getByRole("button", { name: "กลับไปใช้อีเมล Google" }).click();
    await expect(page.getByText("กลับไปใช้อีเมล Google แล้ว")).toBeVisible();
    await expect(page.getByText(notifUser.email)).toBeVisible();
    await expect(page.getByText("(อีเมลบัญชี Google)")).toBeVisible();
    await expect(page.getByRole("button", { name: "กลับไปใช้อีเมล Google" })).toHaveCount(0);

    await page.reload();
    await expect(page.getByText(notifUser.email)).toBeVisible();
    await expect(page.getByText("(อีเมลบัญชี Google)")).toBeVisible();

    // 6. Refused address (send_failed_at) returns to address view with error after reload
    const refusedEmail = `e2e.refused.${shortId}@example.com`;
    await page.getByRole("button", { name: "เปลี่ยนอีเมล" }).click();
    await page.getByLabel("อีเมลที่ต้องการรับการแจ้งเตือน").fill(refusedEmail);
    await page.getByRole("button", { name: "ส่งรหัสยืนยัน" }).click();
    await expect(
      page.getByText(
        `กำลังส่งรหัสไปที่ ${refusedEmail} ระหว่างนี้ยังส่งการแจ้งเตือนไปที่อีเมลเดิม`,
      ),
    ).toBeVisible();

    await harness.markPendingNotificationEmailSendFailed(notifUser.id);
    await page.reload();
    await expect(page.getByLabel("อีเมลที่ต้องการรับการแจ้งเตือน")).toHaveValue(refusedEmail);
    await expect(
      page.getByText("ส่งไปที่อีเมลนี้ไม่ได้ ตรวจสอบอีเมลหรือใช้อีเมลอื่น"),
    ).toBeVisible();
  });

  test("shows unread count on the bell, lists the notice, and clears the badge", async ({
    context,
    page,
  }) => {
    const seller = await harness.createUser({
      publicName: "กระดิ่ง ทด.",
      displayName: "ผู้ใช้ทดสอบกระดิ่ง",
    });
    const listing = await harness.seedListing({
      sellerId: seller.id,
      title: "หนังสือทดสอบกระดิ่งแจ้งเตือน",
      priceThb: 150,
      expiresInDays: -1,
      indexInSearch: false,
    });
    await harness.insertNotification(listing.id, "LISTING_EXPIRED");
    const { rawToken } = await harness.createSession(seller.id);
    await harness.authenticateContext(context, rawToken);

    await page.goto("/");
    const header = page.locator("header");
    const unreadBell = header.getByRole("button", { name: "การแจ้งเตือน ยังไม่ได้อ่าน 1 รายการ" });
    await expect(unreadBell).toBeVisible();
    await expect(unreadBell).toContainText("1");

    await unreadBell.click();
    await expect(page).toHaveURL(/\/$/);
    await expect(header.getByText("ประกาศหมดอายุแล้ว")).toBeVisible();
    await expect(header.getByText(listing.title)).toBeVisible();

    const clearedBell = header.getByRole("button", { name: "การแจ้งเตือน", exact: true });
    await expect(clearedBell).toBeVisible();
    await expect(clearedBell).not.toContainText("1");

    await page.keyboard.press("Escape");
    await expect(header.getByRole("link", { name: "ดูทั้งหมด" })).toHaveCount(0);

    await page.setViewportSize({ width: 390, height: 844 });
    const mobileBell = header.getByRole("link", { name: "การแจ้งเตือน", exact: true });
    await expect(mobileBell).toBeVisible();
    await mobileBell.click();
    await expect(page).toHaveURL(/\/me\/notifications$/);
  });
});
