import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: new URL("/", SITE_URL).toString(),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: new URL("/privacidade", SITE_URL).toString(),
      changeFrequency: "yearly",
      priority: 0.3,
    },
  ];
}