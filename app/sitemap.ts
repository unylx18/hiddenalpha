import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.hiddenalpha.app";

export default function sitemap(): MetadataRoute.Sitemap {
  const now = new Date();
  return [
    { url: `${SITE}/`, lastModified: now, changeFrequency: "daily", priority: 1 },
    { url: `${SITE}/track-record`, lastModified: now, changeFrequency: "hourly", priority: 0.9 },
    { url: `${SITE}/android`, lastModified: now, changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE}/signup`, lastModified: now, changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE}/terms`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
    { url: `${SITE}/risk-disclosure`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];
}
