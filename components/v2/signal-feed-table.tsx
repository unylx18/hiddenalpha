"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowLeft, Check, CircleDot, Loader2, RefreshCw, UserPlus, Users } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { minutesLeft, wibTime, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import { Mark } from "./brand";
import { TerminalSidebar } from "./terminal-navigation";
import SignalBell from "./signal-bell";
import { formatPrice, useSignalFeed } from "./use-signal-feed";

type Filter = "all" | "active" | "closed";

const fmtTime = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
  : "—";

function tzLabel() {
  const m = -new Date().getTimezoneOffset();
  const sign = m >= 0 ? "+" : "-";
  return `UTC${sign}${Math.floor(Math.abs(m) / 60)}${Math.abs(m) % 60 ? ":" + String(Math.abs(m) % 60).padStart(2, "0") : ""}`;
}

function Status({ s, now }: { s: FeedSignal; now: number }) {
  const pct = s.resultPct ?? 0;
  const roe = pct * s.leverage;
  const sign = (v: number) => (v > 0 ? "+" : "") + v.toFixed(2);
  if (s.status === "PENDING") {
    const left = minutesLeft(s.validUntil, now);
    return <span className="inline-flex flex-col text-[var(--ha-warn)]">
      <span className="inline-flex items-center gap-1.5"><CircleDot size={12}/>Menunggu entry</span>
      {s.validUntil && <span className="text-[11px] tabular-nums opacity-90">Valid s/d {wibTime(s.validUntil)} WIB{left !== null ? ` · ${left} mnt lagi` : ""}</span>}
    </span>;
  }
  if (s.status === "OPEN") return <span className="inline-flex items-center gap-1.5 text-[var(--ha-cyan)]"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--ha-cyan)] opacity-60"/><span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--ha-cyan)]"/></span>On running</span>;
  if (s.status === "EXPIRED") return <span className="text-[var(--ha-faint)]">Tidak valid · entry tidak tersentuh</span>;
  const win = (s.resultR ?? 0) > 0;
  const label = s.status === "WIN" ? "TP hit" : s.status === "LOSS" ? "SL hit" : "Time exit";
  return <span className={win ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]"}>
    <b>{label}</b> <span className="tabular-nums">{sign(pct)}%</span>
    <span className="block text-[11px] opacity-80 tabular-nums">{sign(roe)}% ROE · {sign(s.resultR ?? 0)}R{s.ambiguous ? " · same-candle" : ""}</span>
  </span>;
}

/** "Follow this signal": the user marks they are taking it (they still execute on their own exchange). */
function Follow({ s, onChange }: { s: FeedSignal; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const active = s.status === "PENDING" || s.status === "OPEN";
  async function toggle() {
    setBusy(true);
    const db = createClient();
    const { data: { user } } = await db.auth.getUser();
    if (user) {
      if (s.following) await db.from("signal_follows").delete().eq("signal_id", s.id).eq("user_id", user.id);
      else await db.from("signal_follows").insert({ signal_id: s.id, user_id: user.id });
    }
    setBusy(false);
    onChange();
  }
  const count = <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ha-faint)]"><Users size={12}/>{s.followers} orang mengikuti</span>;
  if (!active) return s.followers ? count : null;
  return <div className="flex flex-col items-start gap-1">
    <button type="button" onClick={toggle} disabled={busy} aria-pressed={s.following}
      className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[12px] font-semibold transition disabled:opacity-50 " +
        (s.following ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]" : "border-[var(--ha-line-strong)] text-[var(--ha-ink)] hover:border-[var(--ha-cyan)]")}>
      {busy ? <Loader2 size={12} className="animate-spin"/> : s.following ? <Check size={12}/> : <UserPlus size={12}/>}
      {s.following ? "Diikuti" : "Follow signal"}
    </button>
    {count}
  </div>;
}

export default function SignalFeedTable() {
  const feed = useSignalFeed(30_000);
  const [filter, setFilter] = useState<Filter>("all");
  const tz = useMemo(() => tzLabel(), []);
  const rows = feed.items.filter(s => filter === "all" ? true
    : filter === "active" ? s.status === "PENDING" || s.status === "OPEN"
    : !(s.status === "PENDING" || s.status === "OPEN"));
  const st = feed.stats;

  return <div className="min-h-screen bg-[var(--ha-bg)] font-sans text-[var(--ha-ink)]">
    <div className="flex min-h-screen">
      <TerminalSidebar/>
      <main className="min-w-0 flex-1">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(2,10,16,.82)] px-4 py-3 backdrop-blur-xl lg:px-6">
          <Link href="/terminal" className="flex items-center gap-2 text-[12px] text-[var(--ha-muted)] hover:text-[var(--ha-ink)] lg:hidden"><ArrowLeft size={15}/><Mark/></Link>
          <div>
            <h1 className="text-[18px] font-bold tracking-tight">Signals</h1>
            <p className="text-[11px] text-[var(--ha-faint)]">Sinyal otomatis dari candle tertutup · kamu eksekusi sendiri di exchange · dilacak sampai TP, SL atau tidak valid</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={feed.reload} title="Refresh" className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]"><RefreshCw size={15}/></button>
            <SignalBell/>
          </div>
        </header>

        <div className="mx-auto max-w-[1400px] space-y-4 px-4 py-5 lg:px-6">
          <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ["Win rate", st?.winRate === null || !st ? "—" : `${st.winRate}%`, st && st.closed ? `${st.wins}W · ${st.losses}L` : "No closed trades yet"],
              ["Closed trades", st ? String(st.closed) : "—", "TP, SL or time exit"],
              ["Net result", st ? `${st.totalR > 0 ? "+" : ""}${st.totalR}R` : "—", "Sum of R across closed trades"],
              ["Active now", st ? String(st.active) : "—", "Waiting entry or running"],
            ].map(([k, v, hint]) => <div key={k} className="ha-panel px-4 py-3">
              <div className="text-[10px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">{k}</div>
              <div className={"mt-1 text-[24px] font-bold tabular-nums " + (k === "Net result" && st ? (st.totalR >= 0 ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]") : "")}>{v}</div>
              <div className="text-[11px] text-[var(--ha-faint)]">{hint}</div>
            </div>)}
          </section>

          <section className="ha-panel overflow-hidden">
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--ha-line)] px-4 py-3">
              {(["all", "active", "closed"] as Filter[]).map(f => <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)}
                className={"rounded-md px-3 py-1.5 text-[12px] font-semibold capitalize " + (filter === f ? "bg-[var(--ha-raised)] text-[var(--ha-ink)] shadow-[inset_0_0_0_1px_var(--ha-line-strong)]" : "text-[var(--ha-muted)] hover:text-[var(--ha-ink)]")}>{f}</button>)}
              <span className="ml-auto text-[11px] text-[var(--ha-faint)]">Times in {tz}</span>
            </div>

            {feed.error && <p className="px-4 py-10 text-center text-[13px] text-[var(--ha-muted)]">{feed.error}</p>}
            {!feed.error && !rows.length && <p className="px-4 py-10 text-center text-[13px] text-[var(--ha-muted)]">{feed.loading ? "Loading signals…" : "No signals in this view yet. The scanner checks 12 markets every 5 minutes."}</p>}

            {rows.length > 0 && <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-[13px]">
                <thead className="text-[11px] uppercase tracking-[.12em] text-[var(--ha-faint)]">
                  <tr className="border-b border-[var(--ha-line)]">
                    {["Signal", "Pair", "Position", "Entry", "Take profit", "Stop loss", "Lev.", "Executed", "Status", "Follow"].map(h => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map(s => <tr key={s.id} className="border-b border-[var(--ha-line)] last:border-b-0 hover:bg-[var(--ha-panel-2)]">
                    <td className="px-4 py-3.5 text-[12px] text-[var(--ha-muted)] tabular-nums">{fmtTime(s.signalAt)}{s.source === "replay" && <span className="ml-1.5 rounded bg-[var(--ha-raised)] px-1 text-[10px] text-[var(--ha-faint)]">replay</span>}</td>
                    <td className="px-4 py-3.5"><b>{s.symbol.replace("USDT", "")}/USDT</b><span className="ml-1.5 text-[11px] text-[var(--ha-faint)]">{s.timeframe}</span></td>
                    <td className={"px-4 py-3.5 font-bold tracking-wider " + (s.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{s.side}</td>
                    <td className="px-4 py-3.5 tabular-nums">{formatPrice(s.entry)}</td>
                    <td className="px-4 py-3.5 tabular-nums text-[var(--ha-bull)]">{formatPrice(s.takeProfit)}</td>
                    <td className="px-4 py-3.5 tabular-nums text-[var(--ha-bear)]">{formatPrice(s.stop)}</td>
                    <td className="px-4 py-3.5 text-[var(--ha-muted)]">{s.leverage}x</td>
                    <td className="px-4 py-3.5 text-[12px] text-[var(--ha-muted)] tabular-nums">{fmtTime(s.filledAt)}{s.closedAt && s.filledAt && <span className="block text-[11px] text-[var(--ha-faint)]">closed {fmtTime(s.closedAt).split(" ").slice(-1)}</span>}</td>
                    <td className="px-4 py-3.5"><Status s={s} now={feed.updatedAt ?? 0}/></td>
                    <td className="px-4 py-3.5"><Follow s={s} onChange={() => void feed.reload()}/></td>
                  </tr>)}
                </tbody>
              </table>
            </div>}
          </section>
          <p className="text-[11px] leading-5 text-[var(--ha-faint)]">
            Entry fills when a later 5-minute candle trades through the entry price; unfilled signals expire after 3 bars. If stop and target fall in the same candle the trade counts as a loss.
            Suggested leverage keeps a stop-out near 10% of margin. ROE = price move × leverage, before fees and funding. Not financial advice.
          </p>
        </div>
      </main>
    </div>
  </div>;
}
