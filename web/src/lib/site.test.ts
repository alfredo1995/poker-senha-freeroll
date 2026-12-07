import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("site URL and sitemap", () => {
  it("uses the official domain when NEXT_PUBLIC_SITE_URL is empty", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "");

    const { SITE_URL } = await import("./site");
    const { default: sitemap } = await import("../app/sitemap");

    expect(SITE_URL).toBe("https://www.senhafreeroll.com");
    expect(sitemap().map(({ url }) => url)).toEqual([
      "https://www.senhafreeroll.com/",
      "https://www.senhafreeroll.com/privacidade",
    ]);
  });

  it("trims whitespace and trailing slashes from a configured URL", async () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", " https://example.com/// ");

    const { SITE_URL } = await import("./site");

    expect(SITE_URL).toBe("https://example.com");
  });
});
