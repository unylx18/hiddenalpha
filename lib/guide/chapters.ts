/** The new-member guide: chapter order, the page each one explains, and the suggested day. Text lives in id.ts and en.ts. */
export const GUIDE_SLUGS = ["mulai", "radar", "sinyal", "risiko", "news", "kalender", "outlook", "terminal", "jurnal", "academy"] as const;
export type GuideSlug = typeof GUIDE_SLUGS[number];

export type GuideMeta = { slug: GuideSlug; day: 1 | 2 | 3; minutes: number; page: string; practice: string };

export const GUIDE: readonly GuideMeta[] = [
  { slug: "mulai", day: 1, minutes: 2, page: "/guide", practice: "/radar" },
  { slug: "radar", day: 1, minutes: 3, page: "/radar", practice: "/radar" },
  { slug: "sinyal", day: 1, minutes: 4, page: "/signals", practice: "/signals?guide=1" },
  { slug: "risiko", day: 1, minutes: 4, page: "/risk", practice: "/risk" },
  { slug: "news", day: 2, minutes: 3, page: "/news", practice: "/news" },
  { slug: "kalender", day: 2, minutes: 3, page: "/calendar", practice: "/calendar" },
  { slug: "outlook", day: 2, minutes: 3, page: "/outlook", practice: "/outlook" },
  { slug: "terminal", day: 3, minutes: 3, page: "/terminal", practice: "/terminal" },
  { slug: "jurnal", day: 3, minutes: 3, page: "/journal", practice: "/journal" },
  { slug: "academy", day: 3, minutes: 2, page: "/course", practice: "/course" },
];

/** Chapters to finish before the "read the guide" step on the Radar checklist is ticked. */
export const GUIDE_CHECKLIST_CHAPTERS = 3;

export const isGuideSlug = (value: unknown): value is GuideSlug => (GUIDE_SLUGS as readonly unknown[]).includes(value);

export function guideMeta(slug: GuideSlug): GuideMeta {
  return GUIDE.find(c => c.slug === slug)!;
}

/** Chapter that explains an app page. Only the page itself, not detail pages under it. */
export function guideForPath(path: string): GuideMeta | null {
  return GUIDE.find(c => c.page !== "/guide" && c.page === path) ?? null;
}

/** Known slugs only, no duplicates, in chapter order. */
export function parseGuideDone(raw: unknown): GuideSlug[] {
  if (!Array.isArray(raw)) return [];
  return GUIDE_SLUGS.filter(s => raw.includes(s));
}

export function mergeGuideDone(...lists: readonly (readonly string[])[]): GuideSlug[] {
  return parseGuideDone(lists.flat());
}

/** First chapter that is not finished yet, or null when the guide is complete. */
export function nextChapter(done: readonly string[]): GuideMeta | null {
  return GUIDE.find(c => !done.includes(c.slug)) ?? null;
}

/** Position size before fees: the amount at risk divided by the stop distance. */
export function examplePosition(capital: number, riskPct: number, stopPct: number) {
  const loss = capital * riskPct / 100;
  return { loss, position: stopPct > 0 ? loss / (stopPct / 100) : 0 };
}
