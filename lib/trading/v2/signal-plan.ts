/**
 * Turns a verified Alpha context into a concrete, rule-based trade plan:
 * side, entry, stop, two targets and reward-to-risk.
 *
 * Pure and deterministic. A plan is a recommendation for the trader to review,
 * never an instruction to trade. Anything uncertain returns NO_TRADE with a reason.
 */
export type PlanBias = "BULLISH" | "BEARISH" | "NEUTRAL";

export type SignalPlanInput = {
  bias: PlanBias;
  confidence: number; // 0-100
  close: number;
  atr: number | null; // average true range in price units
  levels: { r1: number | null; r2: number | null; s1: number | null; s2: number | null };
};

export type SignalPlanOptions = {
  minConfidence: number;
  /** Buffer placed beyond the structure level, in ATR. */
  stopBufferAtr: number;
  /** Allowed stop distance, in ATR. */
  minStopAtr: number;
  maxStopAtr: number;
  tp1R: number;
  tp2R: number;
};

export const DEFAULT_PLAN_OPTIONS: SignalPlanOptions = {
  minConfidence: 55,
  stopBufferAtr: 0.25,
  minStopAtr: 0.75,
  maxStopAtr: 3,
  tp1R: 1.5,
  tp2R: 3,
};

export type SignalPlan =
  | {
      status: "SIGNAL";
      side: "LONG" | "SHORT";
      entry: number;
      stop: number;
      tp1: number;
      tp2: number;
      riskPerUnit: number;
      stopAtr: number;
      confidence: number;
      stopSource: "structure" | "atr";
      warnings: string[];
    }
  | { status: "NO_TRADE"; reason: string };

function finitePositive(v: number | null | undefined): v is number {
  return typeof v === "number" && Number.isFinite(v) && v > 0;
}

export function buildSignalPlan(
  input: SignalPlanInput,
  options: SignalPlanOptions = DEFAULT_PLAN_OPTIONS
): SignalPlan {
  const { bias, confidence, close, atr, levels } = input;
  if (!finitePositive(close)) return { status: "NO_TRADE", reason: "No valid reference price." };
  if (bias === "NEUTRAL") return { status: "NO_TRADE", reason: "Market bias is neutral." };
  if (!Number.isFinite(confidence) || confidence < options.minConfidence) {
    return { status: "NO_TRADE", reason: `Confidence ${Math.round(confidence)}% is below the ${options.minConfidence}% minimum.` };
  }
  if (!finitePositive(atr)) return { status: "NO_TRADE", reason: "Volatility (ATR) is unavailable." };

  const side = bias === "BULLISH" ? "LONG" : "SHORT";
  const dir = side === "LONG" ? 1 : -1;
  const structure = side === "LONG" ? levels.s1 : levels.r1;
  const structureValid = finitePositive(structure) && (side === "LONG" ? structure < close : structure > close);

  let stop = structureValid
    ? structure - dir * options.stopBufferAtr * atr
    : close - dir * options.minStopAtr * atr;
  let stopSource: "structure" | "atr" = structureValid ? "structure" : "atr";

  let distance = Math.abs(close - stop);
  if (distance < options.minStopAtr * atr) {
    distance = options.minStopAtr * atr;
    stop = close - dir * distance;
    stopSource = "atr";
  }
  if (distance > options.maxStopAtr * atr) {
    return { status: "NO_TRADE", reason: `Nearest structure stop is ${(distance / atr).toFixed(1)} ATR away (max ${options.maxStopAtr}).` };
  }

  const tp1 = close + dir * options.tp1R * distance;
  const tp2 = close + dir * options.tp2R * distance;
  const warnings: string[] = [];
  const opposing = side === "LONG" ? levels.r1 : levels.s1;
  if (finitePositive(opposing) && (side === "LONG" ? opposing > close && opposing < tp1 : opposing < close && opposing > tp1)) {
    warnings.push(`${side === "LONG" ? "Resistance" : "Support"} ${opposing} sits before TP1.`);
  }
  if (stop <= 0) return { status: "NO_TRADE", reason: "Computed stop is not a valid price." };

  return {
    status: "SIGNAL", side, entry: close, stop, tp1, tp2,
    riskPerUnit: distance, stopAtr: distance / atr, confidence, stopSource, warnings,
  };
}
