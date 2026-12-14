/**
 * Public browser-safe configuration derived from NEXT_PUBLIC_* environment variables.
 * Safe to import from both Client and Server Components.
 */
export const PUBLIC_ENV = {
  webBaseUrl: (process.env.NEXT_PUBLIC_WEB_BASE_URL ?? "http://localhost:3000").replace(/\/$/, ""),
  imgBase: (process.env.NEXT_PUBLIC_IMG_BASE ?? "http://img.localhost:3902").replace(/\/$/, ""),
  uploadOrigin: (process.env.NEXT_PUBLIC_UPLOAD_ORIGIN ?? "http://127.0.0.1:3900").replace(/\/$/, ""),
} as const;
