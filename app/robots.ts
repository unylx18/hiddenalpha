import type { MetadataRoute } from "next";

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://www.hiddenalpha.app";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [{
      userAgent: "*",
      allow: ["/", "/track-record", "/terms", "/privacy", "/risk-disclosure", "/signup", "/login", "/android"],
      disallow: ["/api/", "/radar", "/terminal", "/signals", "/scanner", "/risk", "/journal", "/portfolio", "/account", "/billing", "/onboarding", "/admin", "/auth/"],
    }],
    sitemap: `${SITE}/sitemap.xml`,
  };
}
