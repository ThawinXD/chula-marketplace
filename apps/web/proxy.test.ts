import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

describe("proxy security headers and route-scoped CSP", () => {
  it("applies a per-request nonce CSP on dynamic authenticated/search routes", () => {
    const req = new NextRequest("http://localhost:3000/sell");
    const res = proxy(req);
    const csp = res.headers.get("content-security-policy") ?? "";

    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("permissions-policy")).toContain("geolocation=()");
  });

  it("omits per-request nonce on cached public routes so cached shells stay valid", () => {
    const req = new NextRequest("http://localhost:3000/");
    const res = proxy(req);
    const csp = res.headers.get("content-security-policy") ?? "";

    expect(csp).not.toContain("'nonce-");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("form-action 'self' https://accounts.google.com");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=63072000");
  });

  it("applies nonce CSP across all dynamic routes and non-nonce CSP on cached public routes", () => {
    for (const path of ["/sell", "/me/profile", "/welcome", "/admin/reports", "/search", "/browse", "/items/123/edit"]) {
      const res = proxy(new NextRequest(`http://localhost:3000${path}`));
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp, path).toContain("script-src 'self' 'nonce-");
      expect(res.headers.get("strict-transport-security"), path).toContain("max-age=63072000");
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("permissions-policy"), path).toContain("camera=()");
    }

    for (const path of ["/", "/c/books", "/items/123", "/legal/privacy"]) {
      const res = proxy(new NextRequest(`http://localhost:3000${path}`));
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp, path).not.toContain("'nonce-");
      expect(res.headers.get("strict-transport-security"), path).toContain("max-age=63072000");
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("permissions-policy"), path).toContain("geolocation=()");
    }
  });
});
