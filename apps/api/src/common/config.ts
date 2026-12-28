import { LIMITS, RUNTIME_LIMIT_DEFAULTS } from '@chula-marketplace/shared';
import { z } from 'zod';

const BooleanEnv = z
  .union([z.boolean(), z.string()])
  .transform((v, ctx) => {
    if (typeof v === 'boolean') return v;
    const lowered = v.trim().toLowerCase();
    if (lowered === 'true' || lowered === '1' || lowered === 'yes') return true;
    if (lowered === 'false' || lowered === '0' || lowered === 'no') return false;
    ctx.addIssue({ code: 'custom', message: `Expected boolean string, received "${v}"` });
    return z.NEVER;
  });

const OptionalUrl = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined))
  .pipe(z.url().optional());

const OptionalNonEmpty = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() !== '' ? v.trim() : undefined));

// "address@domain" or "Display Name <address@domain>".
const EMAIL_ADDRESS = String.raw`[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+`;
const EMAIL_FROM_PATTERN = new RegExp(String.raw`^(?:${EMAIL_ADDRESS}|[^<>\r\n]+\s<${EMAIL_ADDRESS}>)$`);

export const ConfigSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8080),
  HOST: z.string().min(1).default('0.0.0.0'),

  // Database (app_api in API process; app_owner only for owner jobs)
  DATABASE_URL: z.string().min(1),
  DATABASE_URL_OWNER: OptionalNonEmpty,

  // Internal BFF authentication (comma-separated for zero-downtime token rotation)
  INTERNAL_API_TOKENS: z
    .string()
    .transform((v) =>
      v
        .split(',')
        .map((t) => t.trim())
        .filter((t) => t.length > 0),
    )
    .refine((tokens) => tokens.length > 0, {
      message: 'INTERNAL_API_TOKENS must contain at least one non-empty token',
    }),

  // Google OAuth & Chula verification switches
  GOOGLE_CLIENT_ID: z.string().min(1),
  CHULA_HD: z.string().min(1).default('student.chula.ac.th'),
  AUTH_REQUIRE_CHULA: BooleanEnv.default(false),
  REVEAL_REQUIRE_CHULA: BooleanEnv.default(false),

  // Sessions, listing quota and photos per listing
  SESSION_IDLE_DAYS: z.coerce.number().int().min(1).max(365).default(14),
  SESSION_MAX_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  MAX_ACTIVE_LISTINGS: z.coerce
    .number()
    .int()
    .min(1)
    .max(50)
    .default(RUNTIME_LIMIT_DEFAULTS.maxActiveListings),
  IMAGES_PER_LISTING_MIN: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIMITS.imagesPerListingCap)
    .default(RUNTIME_LIMIT_DEFAULTS.imagesPerListing.min),
  IMAGES_PER_LISTING_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIMITS.imagesPerListingCap)
    .default(RUNTIME_LIMIT_DEFAULTS.imagesPerListing.max),

  // Policy versions (bumping forces users to re-acknowledge)
  POLICY_TOS_VERSION: z.string().min(1).default('2026-12-28'),
  POLICY_PRIVACY_VERSION: z.string().min(1).default('2026-12-28'),

  // Garage (S3-compatible object storage)
  S3_INTERNAL_ENDPOINT: z.url(),
  S3_PUBLIC_UPLOAD_ENDPOINT: z.url(),
  S3_ACCESS_KEY_ID: z.string().min(1),
  S3_SECRET_ACCESS_KEY: z.string().min(1),
  S3_REGION: z.string().min(1).default('garage'),
  IMG_PUBLIC_BASE: z.url(),

  // Meilisearch
  MEILI_URL: z.url(),
  MEILI_SEARCH_KEY: z.string().min(1),
  MEILI_WRITE_KEY: z.string().min(1),
  MEILI_MASTER_KEY: OptionalNonEmpty,

  // Cloudflare cache purge (optional in local dev/tests)
  CF_ZONE_ID: OptionalNonEmpty,
  CF_API_TOKEN: OptionalNonEmpty,
  CF_PURGE_BATCH: z.coerce.number().int().min(1).max(100).default(30),

  // Email provider (behind EmailSender interface). resend needs EMAIL_API_KEY and EMAIL_FROM.
  EMAIL_PROVIDER: z.enum(['console', 'noop', 'resend']).default('console'),
  EMAIL_API_KEY: OptionalNonEmpty,
  EMAIL_FROM: OptionalNonEmpty,
  // Signs one-click unsubscribe links and email verification codes. Changing it breaks sent links and pending codes.
  EMAIL_UNSUBSCRIBE_SECRET: OptionalNonEmpty.pipe(
    z.string().min(32, 'EMAIL_UNSUBSCRIBE_SECRET must be at least 32 characters').optional(),
  ),

  // Admin alerts webhook (optional in local dev/tests)
  ADMIN_ALERT_WEBHOOK_URL: OptionalUrl,

  // Retention & web origin
  TAKEDOWN_RETENTION_DAYS: z.coerce.number().int().min(1).max(3650).default(365),
  WEB_BASE_URL: z.url(),

  // Controls startup checks and background worker loops (enabled in production/dev; tests can step manually)
  RUN_STARTUP_CHECKS: BooleanEnv.default(true),
  RUN_WORKERS: BooleanEnv.default(true),
}).superRefine((cfg, ctx) => {
  if (cfg.SESSION_IDLE_DAYS > cfg.SESSION_MAX_DAYS) {
    ctx.addIssue({
      code: 'custom',
      path: ['SESSION_IDLE_DAYS'],
      message: 'SESSION_IDLE_DAYS must be <= SESSION_MAX_DAYS',
    });
  }
  if (cfg.IMAGES_PER_LISTING_MIN > cfg.IMAGES_PER_LISTING_MAX) {
    ctx.addIssue({
      code: 'custom',
      path: ['IMAGES_PER_LISTING_MIN'],
      message: 'IMAGES_PER_LISTING_MIN must be <= IMAGES_PER_LISTING_MAX',
    });
  }
  if (Boolean(cfg.CF_ZONE_ID) !== Boolean(cfg.CF_API_TOKEN)) {
    ctx.addIssue({
      code: 'custom',
      path: [cfg.CF_ZONE_ID ? 'CF_API_TOKEN' : 'CF_ZONE_ID'],
      message: 'CF_ZONE_ID and CF_API_TOKEN must both be set together',
    });
  }
  if (cfg.EMAIL_PROVIDER === 'resend' && !cfg.EMAIL_API_KEY) {
    ctx.addIssue({
      code: 'custom',
      path: ['EMAIL_API_KEY'],
      message: 'EMAIL_API_KEY is required when EMAIL_PROVIDER=resend',
    });
  }
  if (cfg.EMAIL_PROVIDER === 'resend' && !cfg.EMAIL_FROM) {
    ctx.addIssue({
      code: 'custom',
      path: ['EMAIL_FROM'],
      message: 'EMAIL_FROM is required when EMAIL_PROVIDER=resend',
    });
  }
  if (cfg.EMAIL_PROVIDER === 'resend' && !cfg.EMAIL_UNSUBSCRIBE_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['EMAIL_UNSUBSCRIBE_SECRET'],
      message: 'EMAIL_UNSUBSCRIBE_SECRET is required when EMAIL_PROVIDER=resend (generate one with: openssl rand -hex 32)',
    });
  }
  if (cfg.EMAIL_FROM && !EMAIL_FROM_PATTERN.test(cfg.EMAIL_FROM)) {
    ctx.addIssue({
      code: 'custom',
      path: ['EMAIL_FROM'],
      message: 'EMAIL_FROM must be "Name <address@domain>" or "address@domain"',
    });
  }
});

export type Config = z.infer<typeof ConfigSchema>;

/**
 * Parses and validates environment variables into a typed Config object.
 * Supports API_DATABASE_URL / API_PORT overrides when sharing the repo root `.env` locally.
 */
export function parseConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const normalized: Record<string, unknown> = {
    ...env,
    DATABASE_URL: env['API_DATABASE_URL'] || env['DATABASE_URL'],
    PORT: env['API_PORT'] || env['PORT'],
  };

  const parsed = ConfigSchema.safeParse(normalized);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid API configuration:\n${issues}`);
  }
  return parsed.data;
}
