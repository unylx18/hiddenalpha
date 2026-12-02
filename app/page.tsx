import type { Metadata } from "next";
import Link from "next/link";
import { createClient } from "@supabase/supabase-js";
import { ArrowRight, BellRing, BookOpen, Check, LineChart, Radar, ShieldCheck, Wallet } from "lucide-react";
import { LogoMark } from "@/components/v2/logo-mark";
import { PLANS, TRIAL_DAYS, formatIdr } from "@/lib/billing/plans";

export const metadata: Metadata = {
  title: { absolute: "Hidden Alpha — Crypto trading terminal with rule-based signals" },
  description: "Rule-based crypto futures signals with entry, take profit, stop loss and leverage, plus a risk manager, journal and portfolio analytics. Try it free for 7 days.",
};
export const revalidate = 300;

type TrackRecord = { closed: number; wins: number; losses: number; net_r: number; since: string | null; active: number };

async function getTrackRecord(): Promise<TrackRecord | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const db = createClient(url, key, { auth: { persistSession: false } });
    const { data, error } = await db.rpc("ha_public_track_record");
    if (error || !data) return null;
    const row = (Array.isArray(data) ? data[0] : data) as TrackRecord | undefined;
    return row ?? null;
  } catch { return null; }
}

const features = [
  { icon: BellRing, title: "Live signal feed", body: "A scanner checks 12 major perpetual pairs every 5 minutes. Each signal comes with entry, two take-profit levels, stop loss, suggested leverage and the exact time it fired." },
  { icon: ShieldCheck, title: "Risk manager & discipline check", body: "Size positions from your account and risk %, and get warned before a plan breaks your own rules: max risk, minimum R:R, daily loss limit." },
  { icon: LineChart, title: "Multi-timeframe terminal", body: "TradingView charts, key levels, trend context across timeframes and a market watchlist in one screen." },
  { icon: Radar, title: "Market scanner", body: "Rank the market by trend, momentum and volume on closed candles only, so the reading does not repaint." },
  { icon: BookOpen, title: "Trading journal", body: "Log every trade with its plan and outcome. See your win rate, average R and the mistakes that cost you most." },
  { icon: Wallet, title: "Portfolio analytics", body: "Track exposure, equity curve and drawdown across your positions." },
];

const faqs = [
  { q: "Are the signals guaranteed to be profitable?", a: "No. Signals come from fixed technical rules, not predictions. Our live results are shown on this page, wins and losses alike. Use them as one input, size every trade small and expect losing streaks." },
  { q: "Does Hidden Alpha trade for me or hold my funds?", a: "No. Hidden Alpha never connects to your exchange balance or places orders. You decide whether and how to take each trade on your own exchange." },
  { q: "What happens after the 7-day trial?", a: "Your access pauses until you choose a plan. There is no card on file and nothing renews automatically, so you are never charged without paying an invoice yourself." },
  { q: "How do I pay?", a: "Checkout runs through Xendit: QRIS, bank virtual accounts, e-wallets and cards. Paying early adds the new period on top of the time you have left." },
  { q: "Which markets are covered?", a: "Signals cover 12 crypto USDT perpetuals on Bybit (BTC, ETH, SOL and others). The terminal also shows XAUUSD and major forex pairs for analysis." },
];

export default async function LandingPage() {
  const record = await getTrackRecord();
  const winRate = record && record.closed > 0 ? Math.round((record.wins / record.closed) * 100) : null;
  const sinceLabel = record?.since ? new Date(record.since).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : null;

  return <div className="min-h-screen bg-[var(--ha-bg)] text-[var(--ha-ink)]">
    <header className="sticky top-0 z-30 border-b border-[var(--ha-line)] bg-[var(--ha-bg)]/85 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
        <Link href="/" className="flex items-center gap-2.5">
          <LogoMark framed className="h-9 w-9"/>
          <span className="text-[14px] font-black tracking-tight">HIDDEN <span className="text-[var(--ha-cyan)]">ALPHA</span></span>
        </Link>
        <nav className="flex items-center gap-2 text-[13px]">
          <a href="#pricing" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] sm:inline">Pricing</a>
          <a href="#faq" className="hidden px-3 py-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)] sm:inline">FAQ</a>
          <Link href="/login" className="px-3 py-2 font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">Sign in</Link>
          <Link href="/signup" className="ha-btn-primary">Start free trial</Link>
        </nav>
      </div>
    </header>

    <section className="relative overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 [background-image:radial-gradient(900px_460px_at_50%_-15%,rgba(34,200,245,.16),transparent)]"/>
      <div className="relative mx-auto max-w-4xl px-5 pb-16 pt-20 text-center">
        <p className="mx-auto mb-5 inline-flex items-center gap-2 rounded-full border border-[var(--ha-line-strong)] px-3 py-1 text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-cyan)]">
          Crypto futures · rule-based signals
        </p>
        <h1 className="text-[38px] font-bold leading-[1.1] tracking-tight sm:text-[54px]">
          Trade with a plan,<br/><span className="text-[var(--ha-cyan)]">not a feeling.</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-[16px] leading-7 text-[var(--ha-muted)]">
          Hidden Alpha gives you signals with exact entry, take profit, stop loss and leverage, then checks every trade against your own risk rules before you place it.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link href="/signup" className="ha-btn-primary px-6 py-3 text-[15px]">Try it free for {TRIAL_DAYS} days <ArrowRight size={16}/></Link>
          <a href="#track-record" className="ha-btn-ghost px-5 py-3 text-[15px]">See live results</a>
        </div>
        <p className="mt-3 text-[12px] text-[var(--ha-faint)]">No card required. Full access during the trial.</p>
      </div>
    </section>

    <section id="track-record" className="mx-auto max-w-5xl scroll-mt-20 px-5 pb-16">
      <div className="ha-panel p-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-[18px] font-bold">Live track record</h2>
            <p className="mt-1 text-[13px] text-[var(--ha-muted)]">Every signal the scanner publishes is tracked to its take profit or stop loss. Nothing is removed.</p>
          </div>
          {sinceLabel && <span className="text-[12px] text-[var(--ha-faint)]">Since {sinceLabel}</span>}
        </div>
        {record && record.closed > 0 ? <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Closed signals", String(record.closed)],
            ["Win rate", winRate === null ? "—" : `${winRate}%`],
            ["Net result", `${record.net_r >= 0 ? "+" : ""}${Number(record.net_r).toFixed(1)}R`],
            ["Open now", String(record.active)],
          ].map(([k, v]) => <div key={k} className="rounded-xl border border-[var(--ha-line)] p-4">
            <div className="text-[11px] uppercase tracking-wider text-[var(--ha-faint)]">{k}</div>
            <div className={"mt-1 text-[24px] font-bold tabular-nums " + (k === "Net result" ? (record.net_r >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]") : "")}>{v}</div>
          </div>)}
        </div> : <p className="mt-5 rounded-xl border border-dashed border-[var(--ha-line-strong)] p-5 text-center text-[13px] text-[var(--ha-muted)]">
          The live scanner started recently. Results appear here as soon as the first signals close.
        </p>}
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">R = multiples of the risk set by each stop loss, before exchange fees and slippage. Past results do not predict future results.</p>
      </div>
    </section>

    <section className="mx-auto max-w-6xl px-5 pb-20">
      <h2 className="mb-2 text-center text-[26px] font-bold tracking-tight">Everything a disciplined trader needs</h2>
      <p className="mb-10 text-center text-[14px] text-[var(--ha-muted)]">One subscription, every tool.</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {features.map(f => <div key={f.title} className="ha-panel p-5">
          <f.icon size={20} className="text-[var(--ha-cyan)]"/>
          <h3 className="mt-3 text-[15px] font-semibold">{f.title}</h3>
          <p className="mt-1.5 text-[13px] leading-6 text-[var(--ha-muted)]">{f.body}</p>
        </div>)}
      </div>
    </section>

    <section id="pricing" className="mx-auto max-w-4xl scroll-mt-20 px-5 pb-20">
      <h2 className="mb-2 text-center text-[26px] font-bold tracking-tight">Simple pricing</h2>
      <p className="mb-10 text-center text-[14px] text-[var(--ha-muted)]">Start with {TRIAL_DAYS} days free. Pick a plan only if it helps you.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {(["monthly", "yearly"] as const).map(id => {
          const p = PLANS[id];
          return <div key={id} className={"ha-panel relative p-6 " + (id === "yearly" ? "shadow-[0_0_0_1px_rgba(34,200,245,.3)]" : "")}>
            {id === "yearly" && <span className="absolute right-5 top-5 rounded-full bg-[var(--ha-cyan-soft)] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[var(--ha-cyan)]">Best value</span>}
            <div className="text-[14px] font-semibold text-[var(--ha-muted)]">{p.name}</div>
            <div className="mt-2 text-[34px] font-bold tabular-nums">{formatIdr(p.priceIdr)}<span className="text-[14px] font-medium text-[var(--ha-faint)]">/{id === "yearly" ? "year" : "month"}</span></div>
            <div className="mt-1 text-[12px] text-[var(--ha-faint)]">{p.note}</div>
            <ul className="mt-5 space-y-2 text-[13px] text-[var(--ha-muted)]">
              {["Live signal feed & desktop alerts", "Terminal, scanner and multi-timeframe analysis", "Risk manager with discipline check", "Journal and portfolio analytics"].map(x =>
                <li key={x} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-[var(--ha-bull)]"/>{x}</li>)}
            </ul>
            <Link href="/signup" className={(id === "yearly" ? "ha-btn-primary" : "ha-btn-ghost") + " mt-6 w-full justify-center py-3"}>Start free trial</Link>
          </div>;
        })}
      </div>
    </section>

    <section id="faq" className="mx-auto max-w-3xl scroll-mt-20 px-5 pb-20">
      <h2 className="mb-8 text-center text-[26px] font-bold tracking-tight">Questions</h2>
      <div className="space-y-3">
        {faqs.map(f => <details key={f.q} className="ha-panel group p-5">
          <summary className="cursor-pointer list-none text-[14px] font-semibold marker:hidden">{f.q}</summary>
          <p className="mt-3 text-[13px] leading-6 text-[var(--ha-muted)]">{f.a}</p>
        </details>)}
      </div>
    </section>

    <section className="mx-auto max-w-4xl px-5 pb-20 text-center">
      <div className="ha-panel p-10">
        <h2 className="text-[24px] font-bold tracking-tight">Your next trade deserves a plan.</h2>
        <Link href="/signup" className="ha-btn-primary mt-6 px-6 py-3 text-[15px]">Start your {TRIAL_DAYS}-day trial <ArrowRight size={16}/></Link>
      </div>
    </section>

    <footer className="border-t border-[var(--ha-line)]">
      <div className="mx-auto max-w-6xl px-5 py-8 text-[12px] leading-6 text-[var(--ha-faint)]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <span>© {new Date().getFullYear()} Hidden Alpha · part of Hidden Co</span>
          <nav className="flex flex-wrap gap-4">
            <Link href="/terms" className="hover:text-[var(--ha-ink)]">Terms</Link>
            <Link href="/privacy" className="hover:text-[var(--ha-ink)]">Privacy</Link>
            <Link href="/risk-disclosure" className="hover:text-[var(--ha-ink)]">Risk Disclosure</Link>
          </nav>
        </div>
        <p className="mt-4 max-w-3xl">Trading leveraged crypto derivatives carries a high risk of losing more than you expect. Hidden Alpha provides educational, rule-based market analysis, not investment advice, and is not a broker or exchange.</p>
      </div>
    </footer>
  </div>;
}
