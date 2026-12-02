/**
 * Personal discipline rules evaluated before a planned trade.
 *
 * Pure and deterministic: the caller supplies the planned trade, the closed
 * journal trades and the clock. Nothing here places, blocks or cancels orders;
 * the verdict is a pre-trade checklist the trader chooses to respect.
 */
import type { ClosedTrade } from "./journal";

/** Same fee-adjusted formula as journal.tradeNetPnl (kept local so this module stays dependency-free). */
function tradeNetPnl(t: ClosedTrade): number {
  return (t.exit - t.entry) * t.quantity * (t.direction === "LONG" ? 1 : -1) - t.feesUsd;
}

export const DISCIPLINE_RULES_STORAGE_KEY = "hiddenalpha:v2:discipline-rules";

export type DisciplineRules = {
  /** Maximum planned risk per trade, percent of equity. */
  maxRiskPercent: number;
  /** Minimum estimated net R:R. 0 disables the rule. */
  minNetRiskReward: number;
  /** Maximum trades closed per local day. 0 disables the rule. */
  maxTradesPerDay: number;
  /** Stop for the day after this many consecutive losing trades. 0 disables. */
  maxConsecutiveLosses: number;
  /** Stop for the day once realized net loss reaches this percent of equity. 0 disables. */
  maxDailyLossPercent: number;
};

export const DEFAULT_DISCIPLINE_RULES: DisciplineRules = {
  maxRiskPercent: 1,
  minNetRiskReward: 1.5,
  maxTradesPerDay: 3,
  maxConsecutiveLosses: 2,
  maxDailyLossPercent: 3,
};

const LIMITS: Record<keyof DisciplineRules, [number, number]> = {
  maxRiskPercent: [0.01, 5],
  minNetRiskReward: [0, 20],
  maxTradesPerDay: [0, 100],
  maxConsecutiveLosses: [0, 50],
  maxDailyLossPercent: [0, 100],
};

/** Validate one rule value; throws with a readable message when out of range. */
export function validateRuleValue(key: keyof DisciplineRules, value: number): number {
  const [min, max] = LIMITS[key];
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${key} must be between ${min} and ${max}.`);
  }
  if ((key === "maxTradesPerDay" || key === "maxConsecutiveLosses") && !Number.isInteger(value)) {
    throw new Error(`${key} must be a whole number.`);
  }
  return value;
}

/** Decode stored rules; invalid or missing fields fall back to defaults. */
export function decodeDisciplineRules(raw: string | null | undefined): DisciplineRules {
  const rules = { ...DEFAULT_DISCIPLINE_RULES };
  if (!raw) return rules;
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { return rules; }
  if (!parsed || typeof parsed !== "object") return rules;
  for (const key of Object.keys(LIMITS) as (keyof DisciplineRules)[]) {
    const value = (parsed as Record<string, unknown>)[key];
    if (typeof value !== "number") continue;
    try { rules[key] = validateRuleValue(key, value); } catch { /* keep default */ }
  }
  return rules;
}

export type CheckStatus = "pass" | "warn" | "block" | "off";
export type DisciplineCheck = {
  id: keyof DisciplineRules;
  label: string;
  status: CheckStatus;
  detail: string;
};
export type DisciplineVerdict = "CLEAR" | "CAUTION" | "STOP";
export type DisciplineEvaluation = {
  verdict: DisciplineVerdict;
  checks: DisciplineCheck[];
  today: {
    trades: number;
    netPnlUsd: number;
    consecutiveLosses: number;
    /** Remaining loss allowance before the daily limit, null when disabled. */
    remainingLossUsd: number | null;
  };
};

export type DisciplineInput = {
  rules: DisciplineRules;
  equityUsd: number;
  plannedRiskPercent: number;
  /** Modeled loss at the stop including costs. */
  plannedLossUsd: number;
  /** Estimated net R:R, or null when no target was set. */
  netRiskReward: number | null;
  trades: readonly ClosedTrade[];
  now: Date;
  /** Minutes east of UTC for the trader's local day (e.g. +480 for WITA). */
  utcOffsetMinutes: number;
};

function localDayKey(timestampMs: number, offsetMinutes: number): string {
  return new Date(timestampMs + offsetMinutes * 60_000).toISOString().slice(0, 10);
}

/** Trades closed on the trader's local calendar day, oldest first. */
export function tradesClosedToday(
  trades: readonly ClosedTrade[], now: Date, utcOffsetMinutes: number
): ClosedTrade[] {
  const today = localDayKey(now.getTime(), utcOffsetMinutes);
  return trades
    .filter(t => localDayKey(Date.parse(t.closedAt), utcOffsetMinutes) === today)
    .sort((a, b) => Date.parse(a.closedAt) - Date.parse(b.closedAt));
}

/** Losing trades at the end of the sequence; a winning or breakeven trade resets it. */
export function trailingLossStreak(tradesOldestFirst: readonly ClosedTrade[]): number {
  let streak = 0;
  for (let i = tradesOldestFirst.length - 1; i >= 0; i--) {
    if (tradeNetPnl(tradesOldestFirst[i]) < 0) streak++;
    else break;
  }
  return streak;
}

const money = (v: number) => (v < 0 ? "-$" : "$") + Math.abs(v).toFixed(2);

export function evaluateDiscipline(input: DisciplineInput): DisciplineEvaluation {
  const { rules, equityUsd, plannedRiskPercent, plannedLossUsd, netRiskReward } = input;
  if (!Number.isFinite(equityUsd) || equityUsd <= 0) throw new Error("Account equity must be above zero.");

  const todays = tradesClosedToday(input.trades, input.now, input.utcOffsetMinutes);
  const netPnlUsd = todays.reduce((sum, t) => sum + tradeNetPnl(t), 0);
  const consecutiveLosses = trailingLossStreak(todays);
  const checks: DisciplineCheck[] = [];

  checks.push(plannedRiskPercent <= rules.maxRiskPercent + 1e-9
    ? { id: "maxRiskPercent", label: "Risk per trade", status: "pass",
        detail: `${plannedRiskPercent}% planned, limit ${rules.maxRiskPercent}%.` }
    : { id: "maxRiskPercent", label: "Risk per trade", status: "block",
        detail: `${plannedRiskPercent}% planned is above your ${rules.maxRiskPercent}% limit.` });

  if (rules.minNetRiskReward === 0) {
    checks.push({ id: "minNetRiskReward", label: "Minimum net R:R", status: "off", detail: "Rule disabled." });
  } else if (netRiskReward === null) {
    checks.push({ id: "minNetRiskReward", label: "Minimum net R:R", status: "warn",
      detail: `No take-profit set, so R:R cannot be checked against ${rules.minNetRiskReward}R.` });
  } else {
    checks.push(netRiskReward >= rules.minNetRiskReward
      ? { id: "minNetRiskReward", label: "Minimum net R:R", status: "pass",
          detail: `${netRiskReward.toFixed(2)}R net, minimum ${rules.minNetRiskReward}R.` }
      : { id: "minNetRiskReward", label: "Minimum net R:R", status: "block",
          detail: `${netRiskReward.toFixed(2)}R net is below your ${rules.minNetRiskReward}R minimum.` });
  }

  if (rules.maxTradesPerDay === 0) {
    checks.push({ id: "maxTradesPerDay", label: "Trades today", status: "off", detail: "Rule disabled." });
  } else {
    const next = todays.length + 1;
    checks.push(next <= rules.maxTradesPerDay
      ? { id: "maxTradesPerDay", label: "Trades today", status: next === rules.maxTradesPerDay ? "warn" : "pass",
          detail: `This would be trade ${next} of ${rules.maxTradesPerDay} today.` }
      : { id: "maxTradesPerDay", label: "Trades today", status: "block",
          detail: `${todays.length} trades already closed today; your limit is ${rules.maxTradesPerDay}.` });
  }

  if (rules.maxConsecutiveLosses === 0) {
    checks.push({ id: "maxConsecutiveLosses", label: "Loss streak", status: "off", detail: "Rule disabled." });
  } else {
    checks.push(consecutiveLosses >= rules.maxConsecutiveLosses
      ? { id: "maxConsecutiveLosses", label: "Loss streak", status: "block",
          detail: `${consecutiveLosses} losses in a row today. Your rule says stop at ${rules.maxConsecutiveLosses}.` }
      : { id: "maxConsecutiveLosses", label: "Loss streak", status: consecutiveLosses > 0 ? "warn" : "pass",
          detail: consecutiveLosses > 0
            ? `${consecutiveLosses} loss${consecutiveLosses > 1 ? "es" : ""} in a row today; limit ${rules.maxConsecutiveLosses}.`
            : "No losing streak today." });
  }

  let remainingLossUsd: number | null = null;
  if (rules.maxDailyLossPercent === 0) {
    checks.push({ id: "maxDailyLossPercent", label: "Daily loss limit", status: "off", detail: "Rule disabled." });
  } else {
    const limitUsd = equityUsd * rules.maxDailyLossPercent / 100;
    const lossSoFar = Math.max(0, -netPnlUsd);
    remainingLossUsd = Math.max(0, limitUsd - lossSoFar);
    if (lossSoFar >= limitUsd) {
      checks.push({ id: "maxDailyLossPercent", label: "Daily loss limit", status: "block",
        detail: `Down ${money(-lossSoFar)} today, at or beyond your ${money(limitUsd)} limit.` });
    } else if (plannedLossUsd > remainingLossUsd) {
      checks.push({ id: "maxDailyLossPercent", label: "Daily loss limit", status: "warn",
        detail: `A stop-out (${money(plannedLossUsd)}) would exceed the ${money(remainingLossUsd)} left before your daily limit.` });
    } else {
      checks.push({ id: "maxDailyLossPercent", label: "Daily loss limit", status: "pass",
        detail: `${money(remainingLossUsd)} of ${money(limitUsd)} daily loss allowance left.` });
    }
  }

  const verdict: DisciplineVerdict = checks.some(c => c.status === "block") ? "STOP"
    : checks.some(c => c.status === "warn") ? "CAUTION" : "CLEAR";

  return { verdict, checks, today: { trades: todays.length, netPnlUsd, consecutiveLosses, remainingLossUsd } };
}
