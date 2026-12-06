import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingExcludes: {
    "*": [
      ".git/**",
      "public/**",
      "**/*.d.ts",
      "*.test.ts",
      "*.test.tsx",
      "*.spec.ts",
      "*.spec.tsx",
      "vitest.config.*",
      "**/.turbo/**",
      "**/coverage/**",
      ".next/cache/**",
      "node_modules/**/test/**",
      "node_modules/**/tests/**",
      "node_modules/**/__tests__/**",
      "node_modules/**/examples/**",
      "node_modules/**/fixtures/**",
      "node_modules/**/benchmark/**",
      "node_modules/**/coverage/**",
      "node_modules/**/docs/**",
      "node_modules/**/doc/**",
      "node_modules/**/README*",
      "node_modules/**/CHANGELOG*",
      "node_modules/**/LICENSE*",
      "node_modules/**/.github/**",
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