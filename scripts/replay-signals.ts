/**
 * Historical replay of the live signal engine on Bybit candles.
 *   ./scripts/replay-signals.sh [days=7] [offsetDays=0]
 * offsetDays shifts the window into the past, e.g. "30 30" replays the 30 days
 * that ended 30 days ago: data the live rules were not tuned on (walk-forward).
 * Runs the exact production pipeline (analysis -> plan -> selection -> lifecycle)
 * at every closed 15m bar, then prints results per rule set. No look-ahead: each
 * step only sees candles closed at that moment. Fees: taker 0.055% per side
 * (Bybit linear default), shown separately as netR after fees. Funding ignored.
 */
import { getBybitKlines, type BybitKline } from "@/lib/market-data/bybit";
import { getBybitTimeframe } from "@/lib/market-data/config/timeframes";
import { calculateV2Context } from "@/lib/trading/v2/stateless-analysis";
import { BAR_MS, SCAN_SYMBOLS, SCAN_TIMEFRAMES, buildCandidate, type AnalysisResult } from "@/lib/trading/v2/signal-scanner";
import { HIGHER_TIMEFRAME, selectSignals, type SelectionOptions, type Side } from "@/lib/trading/v2/signal-selection";
import { DEFAULT_LIFECYCLE, resolveSignal } from "@/lib/trading/v2/signal-lifecycle";

const DAYS = Number(process.argv[2] ?? 7);
const TAKER_FEE = 0.00055;
const OFFSET_DAYS = Number(process.argv[3] ?? 0);
const END = Math.floor(Date.now() / 900_000) * 900_000 - OFFSET_DAYS * 86_400_000;
const START = END - DAYS * 86_400_000;

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function fetchPolitely(symbol: string, timeframe: string, end?: number): Promise<BybitKline[]> {
  for (let attempt = 0; ; attempt++) {
    try {
      await sleep(300);
      return await getBybitKlines(symbol, getBybitTimeframe(timeframe), 1000, end);
    } catch (e) {
      if (attempt >= 6) throw e;
      await sleep(2_000 * (attempt + 1));
    }
  }
}

async function history(symbol: string, timeframe: string, from: number): Promise<BybitKline[]> {
  const out = new Map<number, BybitKline>();
  // Start a few days after the window so trades opened near END can still resolve.
  let end: number | undefined = OFFSET_DAYS > 0 ? Math.min(Date.now(), END + 3 * 86_400_000) : undefined;
  for (let page = 0; page < 12; page++) {
    const rows = await fetchPolitely(symbol, timeframe, end);
    if (!rows.length) break;
    for (const r of rows) out.set(r.openTime, r);
    const oldest = Math.min(...rows.map(r => r.openTime));
    if (oldest <= from) break;
    end = oldest - 1;
  }
  return [...out.values()].sort((a, b) => a.openTime - b.openTime);
}

const realNow = Date.now;
function analyzeAt(symbol: string, timeframe: string, rows: BybitKline[], t: number): AnalysisResult | null {
  const dur = BAR_MS[timeframe];
  const closed = rows.filter(r => r.openTime + dur <= t).slice(-310);
  if (closed.length < 200) return null;
  Date.now = () => t + 1_000;
  try {
    return calculateV2Context({
      symbol, timeframe, duration: dur, provider: "bybit", marketType: "crypto", volumeKind: "traded_contracts",
      requireContinuousHistory: true,
      candles: closed.map(r => ({ openTime: r.openTime, timestamp: new Date(r.openTime).toISOString(), open: +r.open, high: +r.high, low: +r.low, close: +r.close, volume: +r.volume })),
    });
  } catch { return null; } finally { Date.now = realNow; }
}

type Trade = { symbol: string; timeframe: string; side: Side; signalAt: number; status: string; resultR: number | null; closedAt: number | null; feeR: number };

async function main() {
  const frames = [...new Set(SCAN_TIMEFRAMES.flatMap(tf => [tf, HIGHER_TIMEFRAME[tf]]))];
  const data = new Map<string, BybitKline[]>();
  for (const symbol of SCAN_SYMBOLS) {
    for (const tf of frames) data.set(`${symbol}|${tf}`, await history(symbol, tf, START - 320 * BAR_MS[tf]));
    data.set(`${symbol}|5m`, await history(symbol, "5m", START));
  }
  // Analyses are deterministic per (symbol, timeframe, last closed bar): cache them.
  const cache = new Map<string, AnalysisResult | null>();
  const at = (symbol: string, tf: string, t: number) => {
    const barClose = Math.floor(t / BAR_MS[tf]) * BAR_MS[tf];
    const key = `${symbol}|${tf}|${barClose}`;
    if (!cache.has(key)) cache.set(key, analyzeAt(symbol, tf, data.get(`${symbol}|${tf}`)!, barClose));
    return cache.get(key)!;
  };

  const variants: [string, SelectionOptions, string[]?][] = [
    ["old rules (no filter)", { htfMode: "off", maxSameSide: 99, preferTimeframe: "1h" }],
    ["HTF not opposed, cap 2", { htfMode: "not-opposed", maxSameSide: 2, preferTimeframe: "1h" }],
    ["HTF strict, no cap", { htfMode: "strict", maxSameSide: 99, preferTimeframe: "1h" }],
    ["HTF strict, cap 2 (new default)", { htfMode: "strict", maxSameSide: 2, preferTimeframe: "1h" }],
    ["1h only, old rules", { htfMode: "off", maxSameSide: 99, preferTimeframe: "1h" }, ["1h"]],
    ["1h only, HTF strict, cap 2", { htfMode: "strict", maxSameSide: 2, preferTimeframe: "1h" }, ["1h"]],
  ];

  console.log(`Replay ${new Date(START).toISOString()} -> ${new Date(END).toISOString()} (${DAYS}d, ${SCAN_SYMBOLS.length} symbols, 15m+1h)`);
  for (const [name, opts, onlyTf] of variants) {
    const trades: Trade[] = [];
    let active: (Trade & { entry: number; stop: number; tp: number })[] = [];
    for (let t = START; t <= END; t += 900_000) {
      // 1) resolve active trades with 5m candles closed by t
      const next: typeof active = [];
      for (const a of active) {
        const k5 = data.get(`${a.symbol}|5m`)!.map(k => ({ openTime: k.openTime, high: +k.high, low: +k.low, close: +k.close }));
        const r = resolveSignal({ side: a.side, entry: a.entry, stop: a.stop, takeProfit: a.tp, signalAt: a.signalAt }, k5, t,
          { ...DEFAULT_LIFECYCLE, candleMs: 300_000, barMs: BAR_MS[a.timeframe] });
        if (r.status === "PENDING" || r.status === "OPEN") next.push(a);
        else trades.push({ ...a, status: r.status, resultR: r.resultR, closedAt: r.closedAt });
      }
      active = next;
      // 2) scan free symbols on bars that just closed
      const busy = new Set(active.map(a => a.symbol));
      const candidates = SCAN_SYMBOLS.filter(s => !busy.has(s)).flatMap(symbol => SCAN_TIMEFRAMES.flatMap(tf => {
        if (t % BAR_MS[tf] !== 0 || (onlyTf && !onlyTf.includes(tf))) return [];
        const p = at(symbol, tf, t);
        if (!p) return [];
        const htf = at(symbol, HIGHER_TIMEFRAME[tf], t);
        const c = buildCandidate(symbol, tf, p, htf?.alpha.market.bias ?? null);
        return c ? [c] : [];
      }));
      const { selected } = selectSignals(candidates, active, opts);
      for (const c of selected) {
        const row = c.row as unknown as { entry: number; stop: number; take_profit: number };
        active.push({ symbol: c.symbol, timeframe: c.timeframe, side: c.side, signalAt: t, status: "PENDING", resultR: null, closedAt: null,
          feeR: (2 * TAKER_FEE * row.entry) / Math.abs(row.entry - row.stop), entry: row.entry, stop: row.stop, tp: row.take_profit });
      }
    }
    const filled = trades.filter(x => x.status !== "EXPIRED");
    const wins = filled.filter(x => x.status === "WIN").length;
    const losses = filled.filter(x => x.status === "LOSS").length;
    const totalR = filled.reduce((s, x) => s + (x.resultR ?? 0), 0);
    const feeR = filled.reduce((s, x) => s + x.feeR, 0);
    let peak = 0, eq = 0, dd = 0;
    for (const x of [...filled].sort((a, b) => (a.closedAt ?? 0) - (b.closedAt ?? 0))) { eq += x.resultR ?? 0; peak = Math.max(peak, eq); dd = Math.min(dd, eq - peak); }
    const cluster = new Map<number, number>();
    for (const x of filled) if (x.status === "LOSS" && x.closedAt) cluster.set(x.closedAt, (cluster.get(x.closedAt) ?? 0) + 1);
    const worst = Math.max(0, ...cluster.values());
    const pct = (n: number) => (filled.length ? (n / filled.length * 100).toFixed(1) : "0.0");
    console.log(`RESULT|${name}|signals=${trades.length + active.length}|filled=${filled.length}|win=${wins}|loss=${losses}|timeout=${filled.length - wins - losses}|expired=${trades.length - filled.length}|winrate=${pct(wins)}%|netR=${totalR.toFixed(2)}|avgR=${filled.length ? (totalR / filled.length).toFixed(3) : "0"}|netR_afterFees=${(totalR - feeR).toFixed(2)}|avgFeeR=${filled.length ? (feeR / filled.length).toFixed(3) : "0"}|maxDD=${dd.toFixed(2)}R|worstSameCandleLosses=${worst}|open=${active.length}`);
  }
}

main().catch(e => { console.error(e); process.exit(1); });
