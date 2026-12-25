/** Arithmetic behind the interactive demos on the front page and in onboarding. Pure, unit tested. */

/** Capital left after 0..n losses in a row, each risking `riskPct` percent of what is left. */
export function losingStreak(capital: number, riskPct: number, n: number): number[] {
  return Array.from({ length: n + 1 }, (_, i) => capital * (1 - riskPct / 100) ** i);
}

/** Percent gain needed to get back to the starting capital. */
export function gainToRecover(start: number, left: number): number {
  return (start / left - 1) * 100;
}

export type DemoPlan = { lossUsd: number; gainUsd: number; positionUsd: number; rr: number };

/** Long plan before fees. The position is sized so a stop-out costs exactly the chosen risk. */
export function demoPlan(capital: number, riskPct: number, entry: number, stop: number, target: number): DemoPlan {
  const lossUsd = capital * riskPct / 100;
  const rr = (target - entry) / (entry - stop);
  return { lossUsd, gainUsd: lossUsd * rr, positionUsd: lossUsd / ((entry - stop) / entry), rr };
}

export type DemoCandle = { o: number; h: number; l: number; c: number };

/** Hand-written price paths for the signal replay. Invented numbers, entry 100, stop 96, target 108. */
export const REPLAY = { entry: 100, stop: 96, target: 108 } as const;
const BEFORE = [103, 102.1, 102.8, 101.8, 102.3, 101.4, 101.9, 101.2];
const AFTER = {
  target: [99.8, 100.9, 100.1, 98.2, 99.4, 101.6, 100.8, 103.1, 102.3, 104.6, 106.2, 105.1, 108.3],
  stop: [99.8, 101.2, 102.6, 101.7, 103.4, 102, 100.4, 101.1, 98.8, 99.6, 97.4, 95.7],
} as const;
export type ReplayEnd = keyof typeof AFTER;
export const REPLAY_FILL = BEFORE.length;

export function replayCandles(end: ReplayEnd): DemoCandle[] {
  const closes = [...BEFORE, ...AFTER[end]];
  return closes.map((c, i) => {
    const o = i ? closes[i - 1] : 103.6;
    const w = 0.25 + ((i * 7) % 5) * 0.13;
    return { o, c, h: Math.max(o, c) + w, l: Math.min(o, c) - w };
  });
}
