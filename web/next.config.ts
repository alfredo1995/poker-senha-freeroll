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
      "node_modules/**/test/**",
      "node_modules/**/tests/**",
      "node_modules/**/__tests__/**",
      "node_modules/**/benchmark/**",
      "node_modules/**/coverage/**",
      "node_modules/.cache/**",
      "**/*.map",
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