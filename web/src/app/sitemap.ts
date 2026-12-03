import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/site";
import { POKER_ROOMS } from "@/lib/types";

export default function sitemap(): MetadataRoute.Sitemap {
  const main: MetadataRoute.Sitemap = [
    {
      url: new URL("/", SITE_URL).toString(),
      changeFrequency: "hourly",
      priority: 1,
    },
  ];

  const perRoom: MetadataRoute.Sitemap = POKER_ROOMS.map((room) => ({
    url: new URL(`/?room=${encodeURIComponent(room)}`, SITE_URL).toString(),
    changeFrequency: "hourly",
    priority: 0.7,
  }));

  return [...main, ...perRoom];
}