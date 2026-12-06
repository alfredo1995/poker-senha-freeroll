import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "*": [
      ".git/**",
      "public/**",
      "*.test.ts",
      "*.test.tsx",
      "*.spec.ts",
      "*.spec.tsx",
      "vitest.config.*",
      "node_modules/@swc/**",
      "node_modules/.cache/**",
    ],
  },
  images: {
    // Room banners for several poker rooms are SVG assets; Next/Image blocks
    // SVG by default, which left those cards without a themed header.
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    contentDispositionType: "attachment",
  },
};

export default nextConfig;