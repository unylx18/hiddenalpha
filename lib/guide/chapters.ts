/** The new-member guide: a three-card quick start, then one short screen per app page. Text lives in id.ts and en.ts. */
export const GUIDE_SLUGS = ["mulai", "radar", "sinyal", "risiko", "news", "kalender", "outlook", "terminal", "jurnal", "academy"] as const;
export type GuideSlug = typeof GUIDE_SLUGS[number];

/** Progress key for the quick start on /guide. It has no page of its own. */
export const QUICK_START = "mulai";
export type ChapterSlug = Exclude<GuideSlug, typeof QUICK_START>;
export type GuideMeta = { slug: ChapterSlug; page: string };

export const GUIDE: readonly GuideMeta[] = [
  { slug: "radar", page: "/radar" },
  { slug: "sinyal", page: "/signals" },
  { slug: "risiko", page: "/risk" },
  { slug: "news", page: "/news" },
  { slug: "kalender", page: "/calendar" },
  { slug: "outlook", page: "/outlook" },
  { slug: "terminal", page: "/terminal" },
  { slug: "jurnal", page: "/journal" },
  { slug: "academy", page: "/course" },
];

export function chapterFor(slug: string): GuideMeta | null {
  return GUIDE.find(c => c.slug === slug) ?? null;
}

/** Chapter that explains an app page. Only the page itself, not detail pages under it. */
export function guideForPath(path: string): GuideMeta | null {
  return GUIDE.find(c => c.page === path) ?? null;
}

/** Known slugs only, no duplicates, in guide order. */
export function parseGuideDone(raw: unknown): GuideSlug[] {
  if (!Array.isArray(raw)) return [];
  return GUIDE_SLUGS.filter(s => raw.includes(s));
}

export function mergeGuideDone(...lists: readonly (readonly string[])[]): GuideSlug[] {
  return parseGuideDone(lists.flat());
}

/** Position size before fees: the amount at risk divided by the stop distance. */
export function examplePosition(capital: number, riskPct: number, stopPct: number) {
  const loss = capital * riskPct / 100;
  return { loss, position: stopPct > 0 ? loss / (stopPct / 100) : 0 };
}
