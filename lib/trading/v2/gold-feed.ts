export const GOLD_TFS = ["All", "M1", "M5", "H1", "H4"] as const;
export type GoldTF = (typeof GOLD_TFS)[number];
export const GOLD_STRATEGIES = {
  "1m/h1_pullback_reclaim/ny_utc/extended": { tf: "M1", name: "NY Precision Pullback" },
  "5m/trend_two_bar_rejection/ny_utc/extended": { tf: "M5", name: "NY Two-Bar Rejection" },
  "60m/wide_pullback": { tf: "H1", name: "Wide Stop Pullback" },
  "240m/wide_pullback": { tf: "H4", name: "Wide Stop Pullback" },
  "240m/vol_expansion": { tf: "H4", name: "Volatility Expansion" },
} as const;
export type GoldStrategy = keyof typeof GOLD_STRATEGIES;
export type GoldTrialRow = {
  id: string; symbol: "XAUUSD"; strategy: GoldStrategy;
  side: "LONG" | "SHORT"; status: "OPEN" | "TARGET" | "STOPPED" | "EXPIRED" | "INDETERMINATE";
  at: number; entry: number; stop: number; target: number; expiresAt: number;
  netR: number | null; closedAt: number | null; simulated: true; model?: "gold-forward-conservative-v1"|"gold-native-mid-paper-v1"; decisionAt?: number;
};
export type GoldFeed = {
  success: true;
  checkedAt: string;
  provider: { quote: "fresh" | "stale" | "unavailable"; calendar: "reachable" | "unavailable"; calendarCount: number | null; quoteAt: string | null };
  collector: "unverified" | "connected" | "stale" | "disconnected";
  runtime: { observedAt: string; lastTickAt: string | null; m1Close: string | null; h1Bars: number; h4Bars: number; d1Bars: number; replayed: number; blocked: number } | null;
  trialControl?: {enabled:boolean;trialStart:string|null;trialEnd:string|null}|null;
  canProvision: boolean;
  tokenProvisioned: boolean;
  calendarGate: "unverified";
  ledger: "not_connected" | "available" | "unavailable";
  publishing: false;
  items: GoldTrialRow[];
};
export function parseGoldTF(raw: string | undefined): GoldTF {
  return (GOLD_TFS as readonly string[]).includes(raw ?? "") ? raw as GoldTF : "All";
}
export function filterGoldRows(rows: readonly GoldTrialRow[], tf: GoldTF, status: "All" | "Active" | "Closed" | "Indeterminate") {
  return rows.filter(row => (tf === "All" || GOLD_STRATEGIES[row.strategy].tf === tf) &&
    (status === "All" || status === "Active" && row.status === "OPEN" ||
      status === "Closed" && ["TARGET","STOPPED","EXPIRED"].includes(row.status) ||
      status === "Indeterminate" && row.status === "INDETERMINATE"));
}
export function goldTrialStats(rows: readonly GoldTrialRow[]) {
  const closed=rows.filter(r=>["TARGET","STOPPED","EXPIRED"].includes(r.status) && r.netR!==null && Number.isFinite(r.netR));
  const netR=closed.reduce((sum,r)=>sum+r.netR!,0);
  return {active:rows.filter(r=>r.status==="OPEN").length,closed:closed.length,indeterminate:rows.filter(r=>r.status==="INDETERMINATE").length,netR:closed.length?netR:null,winRate:closed.length?closed.filter(r=>r.netR!>0).length/closed.length*100:null};
}
export function classifyGoldQuote(data: unknown, now: number): Pick<GoldFeed["provider"],"quote"|"quoteAt"> {
  if(!data||typeof data!=="object")return {quote:"unavailable",quoteAt:null};
  const q=data as Record<string,unknown>;
  const t=typeof q.timestamp==="string"&&/(?:Z|[+-]\d{2}:\d{2})$/i.test(q.timestamp)?Date.parse(q.timestamp):NaN;
  if(q.symbol!=="XAUUSD"||typeof q.bid!=="number"||typeof q.ask!=="number"||!Number.isFinite(q.bid)||!Number.isFinite(q.ask)||q.bid<=0||q.ask<q.bid||!Number.isFinite(t)||t>now+2000)return {quote:"unavailable",quoteAt:null};
  return {quote:q.stale===false&&now-t<=60000?"fresh":"stale",quoteAt:new Date(t).toISOString()};
}
export function classifyGoldCalendar(data: unknown): Pick<GoldFeed["provider"],"calendar"|"calendarCount"> {
  if(!Array.isArray(data)||!data.length||!data.every(e=>e&&e.countryCode==="US"&&e.currency==="USD"&&typeof e.id!=="undefined"&&typeof e.name==="string"&&typeof e.time==="string"&&Number.isFinite(Date.parse(e.time))))return {calendar:"unavailable",calendarCount:null};
  return {calendar:"reachable",calendarCount:data.length};
}
