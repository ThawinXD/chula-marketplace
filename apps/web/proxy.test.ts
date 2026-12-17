import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

describe("proxy security headers and route-scoped CSP", async () => {
  it("applies a per-request nonce CSP on dynamic authenticated/search routes", async () => {
    const req = new NextRequest("http://localhost:3000/sell");
    const res = await proxy(req);
    const csp = res.headers.get("content-security-policy") ?? "";

    expect(csp).toContain("script-src 'self' 'nonce-");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(res.headers.get("permissions-policy")).toContain("geolocation=()");
  });

  it("omits per-request nonce on cached public routes so cached shells stay valid", async () => {
    const req = new NextRequest("http://localhost:3000/");
    const res = await proxy(req);
    const csp = res.headers.get("content-security-policy") ?? "";

    expect(csp).not.toContain("'nonce-");
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("form-action 'self' https://accounts.google.com");
    expect(res.headers.get("strict-transport-security")).toContain("max-age=63072000");
  });

  it("applies nonce CSP across all dynamic routes and non-nonce CSP on cached public routes", async () => {
    for (const path of ["/sell", "/me/profile", "/welcome", "/admin/reports", "/search", "/browse", "/items/123/edit"]) {
      const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp, path).toContain("script-src 'self' 'nonce-");
      expect(res.headers.get("strict-transport-security"), path).toContain("max-age=63072000");
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("permissions-policy"), path).toContain("camera=()");
    }

    for (const path of ["/", "/c/books", "/items/123", "/legal/privacy"]) {
      const res = await proxy(new NextRequest(`http://localhost:3000${path}`));
      const csp = res.headers.get("content-security-policy") ?? "";
      expect(csp, path).not.toContain("'nonce-");
      expect(res.headers.get("strict-transport-security"), path).toContain("max-age=63072000");
      expect(res.headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(res.headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(res.headers.get("permissions-policy"), path).toContain("geolocation=()");
    }
  });

  it("allows React's prerendered shell scripts by hash next to the nonce, never 'unsafe-inline'", async () => {
    const res = await proxy(new NextRequest("http://localhost:3000/admin/items"));
    const csp = res.headers.get("content-security-policy") ?? "";
    const scriptSrc = csp.split("; ").find((d) => d.startsWith("script-src ")) ?? "";
    // The exact hashes browsers reported as blocked on these routes (Next 16.5 build output).
    for (const hash of [
      "7mu4H06fwDCjmnxxr/xNHyuQC6pLTHr4M2E4jXw5WZs=", // the $RT timing marker
      "kyaKBybsHvqmdq5RcfhCZ+crfD0hW2GQeUy0Bp1fWNg=", // boundary runtime + $RC("B:1","S:1")
      "ot4uWMULOgQERJVeW+1RS4LiQazeh9VYa+IzbwCX43U=", // $RC("B:2","S:2")
    ]) {
      expect(scriptSrc).toContain(`'sha256-${hash}'`);
    }
    expect(scriptSrc).not.toContain("'unsafe-inline'");
    expect(scriptSrc).toMatch(/'nonce-[^']+'/);
  });
});
