import "server-only";
import { z } from "zod";

const BooleanFlagSchema = z
  .string()
  .optional()
  .transform((v) => v?.toLowerCase() === "true");

/** On unless set to "false" (a kill switch that defaults to on). */
const DefaultOnFlagSchema = z
  .string()
  .optional()
  .transform((v) => v?.trim().toLowerCase() !== "false");

const ServerEnvSchema = z.object({
  API_BASE_URL: z
    .string()
    .url()
    .default("http://127.0.0.1:8080/v1")
    .transform((v) => v.replace(/\/$/, "")),
  INTERNAL_API_TOKEN: z.string().default(""),
  CF_ACCESS_CLIENT_ID: z.string().optional().default(""),
  CF_ACCESS_CLIENT_SECRET: z.string().optional().default(""),
  GOOGLE_CLIENT_ID: z.string().optional().default(""),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
  OAUTH_COOKIE_SECRET: z.string().optional().default(""),
  AUTH_REQUIRE_CHULA: BooleanFlagSchema,
  CHULA_HD: z.string().optional().default("student.chula.ac.th"),
  // Link previews show the listing's cover photo on a generated card; "false" returns to the text-only card.
  OG_USE_PRODUCT_PHOTO: DefaultOnFlagSchema,
  MAINTENANCE_BANNER: z
    .string()
    .optional()
    .transform((v) => {
      const trimmed = v?.trim() ?? "";
      return trimmed.length > 0 ? trimmed : null;
    }),
  NEXT_PUBLIC_IMG_BASE: z
    .string()
    .default("http://img.localhost:3902")
    .transform((v) => v.replace(/\/$/, "")),
  NEXT_PUBLIC_UPLOAD_ORIGIN: z
    .string()
    .default("http://127.0.0.1:3900")
    .transform((v) => v.replace(/\/$/, "")),
  NEXT_PUBLIC_WEB_BASE_URL: z
    .string()
    .default("http://localhost:3000")
    .transform((v) => v.replace(/\/$/, "")),
});

export type ServerEnv = z.infer<typeof ServerEnvSchema>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) return cachedEnv;
  cachedEnv = ServerEnvSchema.parse({
    API_BASE_URL: process.env.API_BASE_URL || undefined,
    INTERNAL_API_TOKEN: process.env.INTERNAL_API_TOKEN,
    CF_ACCESS_CLIENT_ID: process.env.CF_ACCESS_CLIENT_ID,
    CF_ACCESS_CLIENT_SECRET: process.env.CF_ACCESS_CLIENT_SECRET,
    GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
    GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
    OAUTH_COOKIE_SECRET: process.env.OAUTH_COOKIE_SECRET,
    AUTH_REQUIRE_CHULA: process.env.AUTH_REQUIRE_CHULA,
    CHULA_HD: process.env.CHULA_HD || undefined,
    OG_USE_PRODUCT_PHOTO: process.env.OG_USE_PRODUCT_PHOTO,
    MAINTENANCE_BANNER: process.env.MAINTENANCE_BANNER,
    NEXT_PUBLIC_IMG_BASE: process.env.NEXT_PUBLIC_IMG_BASE || undefined,
    NEXT_PUBLIC_UPLOAD_ORIGIN: process.env.NEXT_PUBLIC_UPLOAD_ORIGIN || undefined,
    NEXT_PUBLIC_WEB_BASE_URL: process.env.NEXT_PUBLIC_WEB_BASE_URL || undefined,
  });
  return cachedEnv;
}

/** Clears cached env (intended for unit tests only). */
export function resetServerEnvCache(): void {
  cachedEnv = null;
}
