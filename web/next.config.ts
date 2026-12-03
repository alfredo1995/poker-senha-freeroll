import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  images: {
    // Room banners for several poker rooms are SVG assets; Next/Image blocks
    // SVG by default, which left those cards without a themed header.
    dangerouslyAllowSVG: true,
    contentSecurityPolicy: "default-src 'self'; script-src 'none'; sandbox;",
    contentDispositionType: "attachment",
  },
};

export default nextConfig;