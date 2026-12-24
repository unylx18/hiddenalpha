import { parseGuideDone, type GuideSlug } from "../guide/chapters.ts";

/** Answers from the onboarding wizard, stored on the profile and used across the app. */
export type Markets = "crypto" | "forex" | "both";
export type Experience = "new" | "intermediate" | "experienced";

export type OnboardingProfile = {
  markets: Markets | null;
  experience: Experience | null;
  riskPercent: number | null;
  /** Finished guide chapters. */
  guide: GuideSlug[];
};

export function parseOnboarding(raw: unknown): OnboardingProfile {
  const o = raw && typeof raw === "object" ? raw as Record<string, unknown> : {};
  const markets = o.markets === "crypto" || o.markets === "forex" || o.markets === "both" ? o.markets : null;
  const experience = o.experience === "new" || o.experience === "intermediate" || o.experience === "experienced" ? o.experience : null;
  const risk = typeof o.riskPercent === "number" && o.riskPercent > 0 && o.riskPercent <= 5 ? o.riskPercent : null;
  return { markets, experience, riskPercent: risk, guide: parseGuideDone(o.guide) };
}

/** Forex and gold share the Gold signal tab. "Both" does not force a filter. */
export function signalMarket(markets: Markets | null): "crypto" | "gold" | null {
  if (markets === "forex") return "gold";
  if (markets === "crypto") return "crypto";
  return null;
}

/**
 * Where onboarding sends the user. Beginners start with the guide.
 * Experienced crypto traders land on Radar. A forex focus opens Gold signals.
 */
export function afterOnboardingPath(experience: Experience | null, markets: Markets | null): string {
  const market = signalMarket(markets);
  const q = new URLSearchParams();
  if (market) q.set("market", market);
  if (experience === "new") return "/guide";
  if (experience === "experienced" && markets !== "forex") return "/radar";
  const s = q.toString();
  return s ? `/signals?${s}` : "/signals";
}

export function onboardingFinishKey(path: string): "finishGuide" | "finishRadar" | "finishSignals" {
  if (path.startsWith("/guide")) return "finishGuide";
  if (path.startsWith("/radar")) return "finishRadar";
  return "finishSignals";
}
