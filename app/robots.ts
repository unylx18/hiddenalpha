import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://hiddenalpha.vercel.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: "*",
      allow: ["/", "/track-record", "/terms", "/privacy", "/risk-disclosure", "/signup", "/login"],
      disallow: ["/api/", "/radar", "/terminal", "/signals", "/scanner", "/risk", "/journal", "/portfolio", "/account", "/billing", "/onboarding", "/admin", "/auth/"],
    }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
