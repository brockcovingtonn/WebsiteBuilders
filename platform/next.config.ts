import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Self-contained server output, used by the Dockerfile.
  output: "standalone",
  outputFileTracingIncludes: { "/*": ["./drizzle/**/*"] },
  // Local data and secrets must never end up in a build.
  outputFileTracingExcludes: { "/*": ["./.data/**/*", "./.env*", "./tests/**/*"] },
  serverExternalPackages: ["@electric-sql/pglite", "pg", "zipcodes"],
  poweredByHeader: false,
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  turbopack: {
    rules: {
      "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" },
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      // Pages get this from src/proxy.ts, which leaves it off clients' own domains.
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
    ];
  },
};

export default nextConfig;
