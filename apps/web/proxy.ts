import { NextResponse, type NextRequest } from "next/server";
import { reactShellScriptHashes } from "./lib/csp-hashes";

const DYNAMIC_NONCE_PREFIXES = [
  "/sell",
  "/me",
  "/welcome",
  "/admin",
  "/search",
  "/browse",
];

function isDynamicNonceRoute(pathname: string): boolean {
  if (
    DYNAMIC_NONCE_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    )
  ) {
    return true;
  }
  return /^\/items\/[^/]+\/edit(?:\/|$)/.test(pathname);
}

function originOf(rawUrl: string | undefined, fallback: string): string {
  try {
    return new URL(rawUrl || fallback).origin;
  } catch {
    return fallback;
  }
}

function buildCsp(options: { nonce?: string; shellHashes?: readonly string[]; isDev: boolean }): string {
  const imgOrigin = originOf(
    process.env.NEXT_PUBLIC_IMG_BASE,
    "http://img.localhost:3902",
  );
  const uploadOrigin = originOf(
    process.env.NEXT_PUBLIC_UPLOAD_ORIGIN,
    "http://127.0.0.1:3900",
  );

  // Dynamic routes use per-request nonces; cached/public routes rely on Next.js SRI hashes
  // so prerendered shells and cached ISR responses remain valid across requests. The nonce routes
  // are still partly prerendered, so React's fixed shell scripts are allowed by hash as well
  // (lib/csp-hashes.ts): they were written at build time and can't carry this request's nonce.
  const scriptSrc = options.nonce
    ? [`'self'`, `'nonce-${options.nonce}'`, ...(options.shellHashes ?? []), ...(options.isDev ? ["'unsafe-eval'"] : [])].join(" ")
    : `'self' 'unsafe-inline'${options.isDev ? " 'unsafe-eval'" : ""}`;

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: ${imgOrigin} https://lh3.googleusercontent.com`,
    "font-src 'self' data:",
    `connect-src 'self' ${uploadOrigin}`,
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
  ];

  return directives.join("; ");
}

function applySecurityHeaders(headers: Headers, csp: string): void {
  headers.set("Content-Security-Policy", csp);
  headers.set(
    "Strict-Transport-Security",
    "max-age=63072000; includeSubDomains; preload",
  );
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
}

export async function proxy(request: NextRequest): Promise<NextResponse> {
  const isDev = process.env.NODE_ENV === "development";
  const useNonce = isDynamicNonceRoute(request.nextUrl.pathname);

  if (useNonce) {
    const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
    const csp = buildCsp({ nonce, shellHashes: await reactShellScriptHashes(), isDev });
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-nonce", nonce);
    requestHeaders.set("Content-Security-Policy", csp);

    const response = NextResponse.next({
      request: {
        headers: requestHeaders,
      },
    });
    applySecurityHeaders(response.headers, csp);
    return response;
  }

  const csp = buildCsp({ isDev });
  const response = NextResponse.next();
  applySecurityHeaders(response.headers, csp);
  return response;
}

export const config = {
  matcher: [
    {
      source:
        "/((?!api|og|icons|_next/static|_next/image|favicon.ico|icon.svg|apple-icon.png|og-default.png|robots.txt|sitemap.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
