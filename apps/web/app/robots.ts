import type { MetadataRoute } from "next";

/**
 * Crawlers may read the home page, category pages, listing pages, the help page, the legal
 * pages and the sign-in pages. Everything else is kept off:
 *
 * - `/browse` and `/search`: every filter, sort, page or query link goes here, and each one
 *   renders on request and searches the home-server API. A crawler walking every category ×
 *   building combination only burns the API's per-IP search budget, and the category pages
 *   already cover what is worth indexing.
 * - Pages behind a login or for admins, the post-sign-in steps, and the BFF's own `/api/`.
 */
const DISALLOWED_PATHS = [
  "/browse",
  "/search",
  "/me",
  "/sell",
  "/items/*/edit",
  "/welcome",
  "/account-deleted",
  "/admin",
  "/api/",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: DISALLOWED_PATHS,
    },
  };
}
