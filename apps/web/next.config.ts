import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    agentFeedback: true,
    sri: {
      algorithm: "sha256",
    },
  },
  transpilePackages: ["@chula-marketplace/shared"],
  cacheComponents: true,
  partialPrefetching: true,
  cacheLife: {
    browse: {
      stale: 60,
      revalidate: 60,
      expire: 60 * 60 * 24 * 7,
    },
    item: {
      stale: 300,
      revalidate: 300,
      expire: 60 * 60 * 24 * 7,
    },
    meta: {
      stale: 300,
      revalidate: 300,
      expire: 60 * 60 * 24 * 7,
    },
  },
  images: {
    loader: "custom",
    loaderFile: "./lib/image-loader.ts",
  },
  async headers() {
    const securityHeaders = [
      {
        key: "Strict-Transport-Security",
        value: "max-age=63072000; includeSubDomains; preload",
      },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      {
        key: "Permissions-Policy",
        value: "camera=(), microphone=(), geolocation=()",
      },
      { key: "X-Frame-Options", value: "DENY" },
      {
        key: "Content-Security-Policy",
        value: "frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      },
    ];
    return [
      { source: "/api/:path*", headers: securityHeaders },
      { source: "/og/:path*", headers: securityHeaders },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
