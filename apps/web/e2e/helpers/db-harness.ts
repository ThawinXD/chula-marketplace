import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { BrowserContext } from "@playwright/test";
import pg from "pg";

export interface LocalEnvConfig {
  databaseUrl: string;
  meiliUrl: string;
  meiliKey: string;
  imgPublicBase: string;
  policyTosVersion: string;
  policyPrivacyVersion: string;
  apiBaseUrl: string;
  internalApiToken: string;
  emailUnsubscribeSecret: string;
}

function parseEnvFile(filePath: string): Record<string, string> {
  if (!existsSync(filePath)) return {};
  const result: Record<string, string> = {};
  const content = readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx === -1) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

export function loadLocalEnv(): LocalEnvConfig {
  const repoRoot = resolve(__dirname, "../../../..");
  const rootEnv = parseEnvFile(resolve(repoRoot, ".env"));
  const webEnv = parseEnvFile(resolve(repoRoot, "apps/web/.env.local"));

  const get = (key: string, fallback = ""): string =>
    process.env[key] ?? webEnv[key] ?? rootEnv[key] ?? fallback;

  const databaseUrl = get("DATABASE_URL");
  if (!databaseUrl) {
    throw new Error("DATABASE_URL not found in environment or repo .env");
  }

  const rawInternalTokens = get("INTERNAL_API_TOKEN") || get("INTERNAL_API_TOKENS");
  const internalApiToken = rawInternalTokens.split(",")[0]?.trim() ?? "";

  return {
    databaseUrl,
    meiliUrl: get("MEILI_URL", "http://127.0.0.1:7700"),
    meiliKey: get("MEILI_WRITE_KEY") || get("MEILI_MASTER_KEY"),
    imgPublicBase: get("IMG_PUBLIC_BASE", "http://img.localhost:3902"),
    policyTosVersion: get("POLICY_TOS_VERSION", "2026-12-19"),
    policyPrivacyVersion: get("POLICY_PRIVACY_VERSION", "2026-12-24"),
    apiBaseUrl: get("API_BASE_URL", "http://127.0.0.1:8080/v1"),
    internalApiToken,
    emailUnsubscribeSecret: get("EMAIL_UNSUBSCRIBE_SECRET"),
  };
}

function sha256Hex(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

export interface SeededUser {
  id: string;
  email: string;
  publicName: string;
  role: "USER" | "ADMIN";
}

export interface SeededListing {
  id: string;
  title: string;
  priceThb: number;
  categoryId: number;
  categorySlug: string;
  categoryNameTh: string;
  dormBuildingId: number | null;
  dormSlug: string | null;
  dormNameTh: string | null;
}

export class E2EDbHarness {
  readonly env: LocalEnvConfig;
  readonly pool: pg.Pool;

  private readonly createdUserIds = new Set<string>();
  private readonly createdItemIds = new Set<string>();
  private readonly createdAnnouncementIds = new Set<string>();
  private readonly createdTakedownIds = new Set<string>();
  private readonly createdVerificationIds = new Set<string>();
  private readonly displacedAnnouncements: Array<{
    id: string;
    ends_at: Date;
    cancelled_at: Date | null;
  }> = [];

  constructor() {
    this.env = loadLocalEnv();
    this.pool = new pg.Pool({ connectionString: this.env.databaseUrl });
  }

  async close(): Promise<void> {
    await this.pool.end();
  }

  async getLookups(): Promise<{
    categories: Array<{ id: number; slug: string; name_th: string; short_name_th: string }>;
    dorms: Array<{ id: number; slug: string; name_th: string; short_name_th: string }>;
  }> {
    const [cats, dorms] = await Promise.all([
      this.pool.query<{ id: number; slug: string; name_th: string; short_name_th: string }>(
        "SELECT id, slug, name_th, short_name_th FROM categories WHERE is_active = true ORDER BY sort_order ASC, id ASC",
      ),
      this.pool.query<{ id: number; slug: string; name_th: string; short_name_th: string }>(
        "SELECT id, slug, name_th, short_name_th FROM dorm_buildings WHERE is_active = true ORDER BY sort_order ASC, id ASC",
      ),
    ]);
    return { categories: cats.rows, dorms: dorms.rows };
  }

  async createUser(options: {
    role?: "USER" | "ADMIN";
    isChulaVerified?: boolean;
    displayName?: string;
    publicName?: string;
    customName?: string | null;
    withPolicyAck?: boolean;
  } = {}): Promise<SeededUser> {
    const id = randomUUID();
    const short = id.slice(0, 8);
    const role = options.role ?? "USER";
    const isChulaVerified = options.isChulaVerified ?? true;
    const email = isChulaVerified
      ? `e2e.${short}@student.chula.ac.th`
      : `e2e.${short}@example.com`;
    const displayName = options.displayName ?? `นิสิตทดสอบ ${short}`;
    const publicName = options.publicName ?? `นิสิต ${short.slice(0, 3)}.`;
    const googleId = `e2e-google-${id}`;

    await this.pool.query(
      `INSERT INTO users (id, google_id, email, display_name, public_name, custom_name, is_chula_verified, role, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'ACTIVE')`,
      [
        id,
        googleId,
        email,
        displayName,
        publicName,
        options.customName ?? null,
        isChulaVerified,
        role,
      ],
    );
    this.createdUserIds.add(id);

    if (options.withPolicyAck !== false) {
      await this.pool.query(
        `INSERT INTO user_consents (user_id, consent_type, policy_version, record_type, granted)
         VALUES ($1, 'TOS_ACK', $2, 'ACKNOWLEDGEMENT', true),
                ($1, 'PRIVACY_NOTICE_ACK', $3, 'ACKNOWLEDGEMENT', true)`,
        [id, this.env.policyTosVersion, this.env.policyPrivacyVersion],
      );
    }

    return { id, email, publicName, role };
  }

  async createSession(
    userId: string,
    options: { ageMinutes?: number } = {},
  ): Promise<{ rawToken: string; sessionId: string }> {
    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = sha256Hex(rawToken);
    const ageMs = (options.ageMinutes ?? 0) * 60_000;
    const createdAt = new Date(Date.now() - ageMs);
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const res = await this.pool.query<{ id: string }>(
      `INSERT INTO sessions (user_id, token_hash, created_at, last_active_at, expires_at, created_ip, last_ip, user_agent)
       VALUES ($1, $2, $3, $4, $5, '127.0.0.1', '127.0.0.1', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0')
       RETURNING id`,
      [userId, tokenHash, createdAt, new Date(), expiresAt],
    );
    return { rawToken, sessionId: res.rows[0]!.id };
  }

  async getPendingNotificationEmailCode(
    userId: string,
  ): Promise<{ verificationId: string; email: string; code: string } | null> {
    if (!this.env.emailUnsubscribeSecret) {
      throw new Error(
        "EMAIL_UNSUBSCRIBE_SECRET must be set in .env to derive verification codes in E2E tests",
      );
    }
    const res = await this.pool.query<{ id: string; email: string }>(
      "SELECT id, email FROM notification_email_verifications WHERE user_id = $1",
      [userId],
    );
    const row = res.rows[0];
    if (!row) return null;
    this.createdVerificationIds.add(row.id);
    const digest = createHmac("sha256", this.env.emailUnsubscribeSecret)
      .update(`email-code:${row.id}`)
      .digest();
    const code = String(digest.readUIntBE(0, 6) % 1_000_000).padStart(6, "0");
    return { verificationId: row.id, email: row.email, code };
  }

  async markPendingNotificationEmailSendFailed(userId: string): Promise<void> {
    const res = await this.pool.query<{ id: string }>(
      "SELECT id FROM notification_email_verifications WHERE user_id = $1",
      [userId],
    );
    for (const row of res.rows) {
      this.createdVerificationIds.add(row.id);
    }
    await this.pool.query(
      "UPDATE notification_email_verifications SET send_failed_at = NOW() WHERE user_id = $1",
      [userId],
    );
  }

  async revokeUserSessions(userId: string): Promise<void> {
    await this.pool.query(
      "UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL",
      [userId],
    );
  }

  async insertNotification(
    itemId: string,
    kind: "LISTING_EXPIRED" | "LISTING_HIDDEN" | "LISTING_RESTORED" | "LISTING_REMOVED",
  ): Promise<string> {
    const id = randomUUID();
    await this.pool.query(
      "INSERT INTO notifications (id, item_id, kind) VALUES ($1, $2, $3)",
      [id, itemId, kind],
    );
    return id;
  }

  async authenticateContext(
    context: BrowserContext,
    rawToken: string,
    baseURL = "http://localhost:3000",
  ): Promise<void> {
    // Chromium treats localhost as a Secure Context so __Host-* cookies work on http://localhost,
    // but CDP Storage.setCookies requires an https:// URL when setting Secure __Host-* cookies.
    const parsed = new URL(baseURL);
    const secureUrl =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
        ? `https://${parsed.host}/`
        : baseURL;

    await context.addCookies([
      {
        name: "__Host-session",
        value: rawToken,
        url: secureUrl,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
      },
      {
        name: "__Host-signed-in",
        value: "1",
        url: secureUrl,
        httpOnly: false,
        secure: true,
        sameSite: "Lax",
      },
    ]);
  }

  async clearContextAuth(context: BrowserContext): Promise<void> {
    await context.clearCookies();
  }

  async seedListing(options: {
    sellerId: string;
    title: string;
    description?: string;
    priceThb: number;
    categorySlug?: string;
    dormSlug?: string | null;
    status?: "ACTIVE" | "SOLD" | "REMOVED" | "UNDER_REVIEW" | "REMOVED_BY_ADMIN" | "PURGED";
    expiresInDays?: number;
    tags?: string[];
    contactLinks?: { line?: string; instagram?: string; facebook?: string } | null;
    sellerVerified?: boolean;
    indexInSearch?: boolean;
  }): Promise<SeededListing> {
    const lookups = await this.getLookups();
    const category =
      (options.categorySlug
        ? lookups.categories.find((c) => c.slug === options.categorySlug)
        : lookups.categories[0]) ?? lookups.categories[0]!;
    const dorm =
      options.dormSlug === null
        ? null
        : options.dormSlug
          ? (lookups.dorms.find((d) => d.slug === options.dormSlug) ?? null)
          : (lookups.dorms[0] ?? null);

    const id = randomUUID();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + (options.expiresInDays ?? 14) * 24 * 60 * 60 * 1000);
    const status = options.status ?? "ACTIVE";
    const isEnded =
      status === "SOLD" ||
      status === "REMOVED" ||
      status === "REMOVED_BY_ADMIN" ||
      status === "PURGED";
    const endedAt = isEnded ? now : null;
    const contactLinks = isEnded
      ? null
      : options.contactLinks === undefined
        ? { line: "e2e_seller_line" }
        : options.contactLinks;

    await this.pool.query(
      `INSERT INTO items (
         id, seller_id, category_id, dorm_building_id, title, description, price_thb,
         contact_links, status, published_at, expires_at, ended_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
      [
        id,
        options.sellerId,
        category.id,
        dorm?.id ?? null,
        options.title,
        options.description ?? "รายละเอียดสินค้าสำหรับทดสอบระบบ E2E",
        options.priceThb,
        contactLinks ? JSON.stringify(contactLinks) : null,
        status,
        now,
        expiresAt,
        endedAt,
      ],
    );
    this.createdItemIds.add(id);

    // Insert a dummy image metadata row so cards & detail pages have a valid image record
    const imgId = randomUUID();
    await this.pool.query(
      `INSERT INTO item_images (id, item_id, object_key, thumb_key, width, height, display_order)
       VALUES ($1, $2, $3, $4, 800, 800, 1)`,
      [imgId, id, `items/${id}/${imgId}-full.webp`, `items/${id}/${imgId}-thumb.webp`],
    );

    const tags = options.tags ?? [];
    for (const tagName of tags) {
      const tagRes = await this.pool.query<{ id: number }>(
        `INSERT INTO tags (name, is_predefined) VALUES ($1, false)
         ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [tagName],
      );
      await this.pool.query(
        "INSERT INTO item_tags (item_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [id, tagRes.rows[0]!.id],
      );
    }

    if (options.indexInSearch !== false && status === "ACTIVE" && expiresAt.getTime() > Date.now()) {
      await this.upsertMeiliDocument({
        id,
        title: options.title,
        description: options.description ?? "รายละเอียดสินค้าสำหรับทดสอบระบบ E2E",
        tags,
        priceThb: options.priceThb,
        categoryId: category.id,
        dormBuildingId: dorm?.id ?? null,
        status,
        expiresAtUnix: Math.floor(expiresAt.getTime() / 1000),
        publishedAtUnix: Math.floor(now.getTime() / 1000),
        sellerVerified: options.sellerVerified ?? true,
        coverImageBaseUrl: `${this.env.imgPublicBase}/items/${id}/${imgId}`,
      });
    }

    return {
      id,
      title: options.title,
      priceThb: options.priceThb,
      categoryId: category.id,
      categorySlug: category.slug,
      categoryNameTh: category.name_th,
      dormBuildingId: dorm?.id ?? null,
      dormSlug: dorm?.slug ?? null,
      dormNameTh: dorm?.name_th ?? null,
    };
  }

  trackItemId(itemId: string): void {
    this.createdItemIds.add(itemId);
  }

  trackAnnouncementId(id: string): void {
    this.createdAnnouncementIds.add(id);
  }

  trackTakedownId(id: string): void {
    this.createdTakedownIds.add(id);
  }

  /** Temporarily suspends any pre-existing active or scheduled announcements without violating DB window constraints. */
  async suspendPreExistingAnnouncements(): Promise<void> {
    const res = await this.pool.query<{
      id: string;
      ends_at: Date;
      cancelled_at: Date | null;
    }>(
      `SELECT id, ends_at, cancelled_at FROM announcements
       WHERE cancelled_at IS NULL AND ends_at > NOW()`,
    );
    for (const row of res.rows) {
      if (!this.createdAnnouncementIds.has(row.id)) {
        this.displacedAnnouncements.push(row);
        await this.pool.query(
          `WITH ref AS (SELECT clock_timestamp() AS ts)
           UPDATE announcements
           SET
             cancelled_at = CASE WHEN starts_at >= ref.ts THEN starts_at ELSE announcements.cancelled_at END,
             ends_at = CASE WHEN starts_at < ref.ts THEN ref.ts ELSE announcements.ends_at END
           FROM ref
           WHERE announcements.id = $1`,
          [row.id],
        );
      }
    }
  }

  async upsertMeiliDocument(doc: Record<string, unknown>): Promise<void> {
    if (!this.env.meiliKey) return;
    const res = await fetch(`${this.env.meiliUrl}/indexes/items/documents`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.env.meiliKey}`,
      },
      body: JSON.stringify([doc]),
    });
    if (!res.ok) return;
    const { taskUid } = (await res.json()) as { taskUid?: number };
    if (typeof taskUid === "number") {
      await this.waitForMeiliTask(taskUid);
    }
  }

  async deleteMeiliDocuments(ids: string[]): Promise<void> {
    if (!this.env.meiliKey || ids.length === 0) return;
    const res = await fetch(`${this.env.meiliUrl}/indexes/items/documents/delete-batch`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.env.meiliKey}`,
      },
      body: JSON.stringify(ids),
    }).catch(() => null);
    if (!res || !res.ok) return;
    const { taskUid } = (await res.json()) as { taskUid?: number };
    if (typeof taskUid === "number") {
      await this.waitForMeiliTask(taskUid);
    }
  }

  private async waitForMeiliTask(taskUid: number): Promise<void> {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      const res = await fetch(`${this.env.meiliUrl}/tasks/${taskUid}`, {
        headers: { Authorization: `Bearer ${this.env.meiliKey}` },
      }).catch(() => null);
      if (res?.ok) {
        const task = (await res.json()) as { status?: string };
        if (task.status === "succeeded" || task.status === "failed") return;
      }
      await new Promise((r) => setTimeout(r, 80));
    }
  }

  async cleanup(): Promise<void> {
    const userIds = Array.from(this.createdUserIds);
    const itemIds = Array.from(this.createdItemIds);
    const announcementIds = Array.from(this.createdAnnouncementIds);
    const takedownIds = Array.from(this.createdTakedownIds);
    const verificationIds = Array.from(this.createdVerificationIds);

    // Also include any items created via UI by our test users
    if (userIds.length > 0) {
      const userVerifications = await this.pool.query<{ id: string }>(
        "SELECT id FROM notification_email_verifications WHERE user_id = ANY($1::uuid[])",
        [userIds],
      );
      for (const row of userVerifications.rows) {
        verificationIds.push(row.id);
      }

      const userItems = await this.pool.query<{ id: string }>(
        "SELECT id FROM items WHERE seller_id = ANY($1::uuid[])",
        [userIds],
      );
      for (const row of userItems.rows) {
        itemIds.push(row.id);
      }

      const userAnnouncements = await this.pool.query<{ id: string }>(
        "SELECT id FROM announcements WHERE created_by = ANY($1::uuid[])",
        [userIds],
      );
      for (const row of userAnnouncements.rows) {
        announcementIds.push(row.id);
      }

      const userTakedowns = await this.pool.query<{ id: string }>(
        "SELECT id FROM takedown_requests WHERE recorded_by = ANY($1::uuid[])",
        [userIds],
      );
      for (const row of userTakedowns.rows) {
        takedownIds.push(row.id);
      }
    }

    const uniqueItemIds = Array.from(new Set(itemIds));
    const uniqueAnnouncementIds = Array.from(new Set(announcementIds));
    const uniqueTakedownIds = Array.from(new Set(takedownIds));
    const uniqueVerificationIds = Array.from(new Set(verificationIds));

    await this.deleteMeiliDocuments(uniqueItemIds);

    if (uniqueVerificationIds.length > 0) {
      await this.pool.query(
        "DELETE FROM outbox WHERE topic = 'EMAIL_ADDRESS_CODE' AND payload->>'verificationId' = ANY($1::text[])",
        [uniqueVerificationIds],
      );
    }

    if (uniqueTakedownIds.length > 0) {
      await this.pool.query("DELETE FROM takedown_requests WHERE id = ANY($1::uuid[])", [
        uniqueTakedownIds,
      ]);
    }
    if (uniqueAnnouncementIds.length > 0) {
      await this.pool.query("DELETE FROM announcements WHERE id = ANY($1::uuid[])", [
        uniqueAnnouncementIds,
      ]);
    }
    if (uniqueItemIds.length > 0) {
      await this.pool.query("DELETE FROM reports WHERE item_id = ANY($1::uuid[])", [uniqueItemIds]);
      await this.pool.query("DELETE FROM item_daily_views WHERE item_id = ANY($1::uuid[])", [
        uniqueItemIds,
      ]);
      await this.pool.query("DELETE FROM item_tags WHERE item_id = ANY($1::uuid[])", [
        uniqueItemIds,
      ]);
      await this.pool.query("DELETE FROM item_images WHERE item_id = ANY($1::uuid[])", [
        uniqueItemIds,
      ]);
      await this.pool.query("DELETE FROM user_consents WHERE item_id = ANY($1::uuid[])", [
        uniqueItemIds,
      ]);
      await this.pool.query("DELETE FROM items WHERE id = ANY($1::uuid[])", [uniqueItemIds]);
    }
    if (userIds.length > 0) {
      await this.pool.query(
        "DELETE FROM notification_email_verifications WHERE user_id = ANY($1::uuid[])",
        [userIds],
      );
      await this.pool.query("DELETE FROM notification_emails WHERE user_id = ANY($1::uuid[])", [
        userIds,
      ]);
      await this.pool.query("DELETE FROM reports WHERE reporter_id = ANY($1::uuid[])", [userIds]);
      await this.pool.query("DELETE FROM sessions WHERE user_id = ANY($1::uuid[])", [userIds]);
      await this.pool.query("DELETE FROM user_avatars WHERE user_id = ANY($1::uuid[])", [userIds]);
      await this.pool.query("DELETE FROM user_consents WHERE user_id = ANY($1::uuid[])", [userIds]);
      await this.pool.query("DELETE FROM erasures WHERE user_id = ANY($1::uuid[])", [userIds]);
      await this.pool.query(
        "DELETE FROM access_logs WHERE actor_id = ANY($1::uuid[]) OR target_id = ANY($2::uuid[])",
        [userIds, Array.from(new Set([...userIds, ...uniqueItemIds]))],
      );
      await this.pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
    }

    for (const prev of this.displacedAnnouncements) {
      await this.pool.query(
        "UPDATE announcements SET ends_at = $2, cancelled_at = $3 WHERE id = $1",
        [prev.id, prev.ends_at, prev.cancelled_at],
      );
    }
  }
}
