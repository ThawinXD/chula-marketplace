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
