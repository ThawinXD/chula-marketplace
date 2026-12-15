import { describe, expect, it } from "vitest";
import robots from "@/app/robots";

type Rule = { userAgent?: string | string[]; allow?: string | string[]; disallow?: string | string[] };

function asList(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Turns a robots.txt path pattern into a regex: `*` matches anything, `$` anchors the end. */
function patternToRegExp(pattern: string): RegExp {
  const anchored = pattern.endsWith("$");
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .split("*")
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${body}${anchored ? "$" : ""}`);
}

/**
 * Decides a URL path the way Google and RFC 9309 do: the longest matching pattern wins,
 * and `allow` wins a tie.
 */
function isAllowed(path: string): boolean {
  const { rules } = robots();
  const rule = (Array.isArray(rules) ? rules : [rules]).find((r: Rule) =>
    asList(r.userAgent).includes("*"),
  ) as Rule;

  let best = { length: -1, allow: true };
  for (const [patterns, allow] of [
    [asList(rule.allow), true],
    [asList(rule.disallow), false],
  ] as const) {
    for (const pattern of patterns) {
      if (!patternToRegExp(pattern).test(path)) continue;
      if (pattern.length > best.length || (pattern.length === best.length && allow)) {
        best = { length: pattern.length, allow };
      }
    }
  }
  return best.allow;
}

describe("robots.txt", () => {
  it.each([
    "/",
    "/c/electronics",
    "/items/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
    "/og/items/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
    "/legal/terms",
    "/legal/privacy",
    "/login",
    "/signup",
  ])("lets crawlers read the public page %s", (path) => {
    expect(isAllowed(path)).toBe(true);
  });

  it.each([
    "/browse?category=books&dorm=champi",
    "/browse?page=2",
    "/search?q=fan",
    "/me",
    "/me/listings",
    "/sell",
    "/items/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/edit",
    "/welcome",
    "/account-deleted",
    "/admin/users",
    "/api/items/0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b/contact",
  ])("keeps crawlers off %s", (path) => {
    expect(isAllowed(path)).toBe(false);
  });
});
