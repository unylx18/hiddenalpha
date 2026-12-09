"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, BellRing, FlaskConical, Loader2, ShieldAlert } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAccount } from "@/components/account/account-context";
import PushToggle from "@/components/account/push-toggle";

/**
 * Gold Lab: experimental XAUUSDT engines (supabase/functions/gold-lab). Opt-in only.
 * Every result is shown twice: before costs (headline) and after an assumed broker spread (small, next to it).
 */
type Engine = "grid15" | "ny5" | "sc15" | "sc5" | "h4" | "d1";
type Row = { id: string; engine: Engine; side: "LONG" | "SHORT"; signal_at: string; entry: number; stop: number; target: number | null;
  levels: number[] | null; status: "PENDING" | "OPEN" | "WIN" | "LOSS" | "EXPIRED"; filled_at: string | null; closed_at: string | null;
  exit_price: number | null; exit_reason: string | null; gross_r: number | null; net_r: number | null };

export const ENGINES: Record<Engine, { name: string; tf: string; style: string; risk: "tinggi" | "sedang" }> = {
  grid15: { name: "Gold Grid (risiko tinggi)", tf: "M15", style: "Averaging down 3 tahap (lot 1-1-2), TP kecil di atas harga rata-rata, hard stop wajib", risk: "tinggi" },
  sc15: { name: "Gold Scalp 15m", tf: "M15", style: "Beli turun sesaat searah tren 4 jam, TP 0,25R, SL 1 ATR", risk: "tinggi" },
  sc5: { name: "Gold Scalp 5m", tf: "M5", style: "Beli turun sesaat searah tren 1 jam, TP 0,25R, SL lebar 3 ATR", risk: "tinggi" },
  ny5: { name: "Gold NY 5m", tf: "M5", style: "Sesi New York (20.00–01.00 WIB), pantulan EMA20 searah tren 1J/4J, TP 1,5R", risk: "sedang" },
  h4: { name: "Gold Swing 4J", tf: "H4", style: "Breakout 20 candle + filter EMA50/200, trailing stop", risk: "sedang" },
  d1: { name: "Gold Harian", tf: "D1", style: "Momentum 20 hari > 2%, trailing stop, tahan sampai 40 hari", risk: "sedang" },
};
const ORDER: Engine[] = ["grid15", "sc15", "sc5", "ny5", "h4", "d1"];

/**
 * Replay of the live engine code on Bybit XAUUSDT 1m data, 9 Mar – 9 Dec 2026 (gross = no costs;
 * net = 0.005%/side spread, 0.002% slippage on market fills, 0.005% per 8h). One trade at a time per engine.
 */
export const BACKTEST: Record<Engine, { n: number; perDay: number; wrG: number; avgG: number; wrN: number; avgN: number }> = {
  grid15: { n: 689, perDay: 2.9, wrG: 97, avgG: 0.017, wrN: 76, avgN: -0.017 },
  sc15: { n: 568, perDay: 2.4, wrG: 80, avgG: -0.003, wrN: 66, avgN: -0.154 },
  sc5: { n: 1190, perDay: 5.1, wrG: 75, avgG: -0.06, wrN: 67, avgN: -0.183 },
  ny5: { n: 91, perDay: 0.4, wrG: 52, avgG: 0.164, wrN: 52, avgN: 0.128 },
  h4: { n: 30, perDay: 0.13, wrG: 53, avgG: 0.344, wrN: 53, avgN: 0.309 },
  d1: { n: 10, perDay: 0.04, wrG: 70, avgG: 0.293, wrN: 70, avgN: 0.218 },
};

const px = (v: number | null | undefined) => v == null ? "—" : Number(v).toFixed(2);
const r2 = (v: number) => (v > 0 ? "+" : "") + v.toFixed(2) + "R";
const wib = (iso: string) => new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " WIB";
const tone = (v: number) => v > 0 ? "text-[var(--ha-bull)]" : v < 0 ? "text-[var(--ha-bear)]" : "text-[var(--ha-muted)]";

/** XAUUSD: 1 lot = 100 oz, so a 1.00 move is $100 per lot. */
function lotFor(balance: number, riskPct: number, distance: number) {
  if (!(balance > 0) || !(riskPct > 0) || !(distance > 0)) return null;
  return Math.max(0, Math.floor((balance * riskPct / 100) / (distance * 100) * 100) / 100);
}

function OptIn({ onDone }: { onDone: () => void }) {
  const [ok, setOk] = useState(false), [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function accept() {
    setBusy(true); setErr("");
    const { error } = await createClient().rpc("ha_gold_lab_set_optin", { p_on: true, p_push: true });
    setBusy(false);
    if (error) setErr(error.message); else onDone();
  }
  return <section className="ha-panel space-y-4 p-5">
    <div className="flex items-center gap-3">
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-[rgba(245,185,66,.14)] text-[var(--ha-warn)]"><ShieldAlert size={22}/></span>
      <div><h2 className="text-[16px] font-semibold">Sebelum membuka Gold Lab</h2><p className="text-[12px] text-[var(--ha-faint)]">Baca sampai habis. Ini bukan sinyal utama Hidden Alpha.</p></div>
    </div>
    <ul className="list-disc space-y-2 pl-5 text-[13px] leading-6 text-[var(--ha-muted)]">
      <li>Semua engine di sini <b className="text-[var(--ha-ink)]">eksperimental</b>. Dalam backtest 9 bulan, Scalp 15m dan Scalp 5m <b className="text-[var(--ha-ink)]">rugi setelah biaya</b>, dan Scalp 5m sudah rugi tipis bahkan sebelum biaya. Gold Grid untung tipis sebelum biaya dan rugi tipis setelah spread broker.</li>
      <li>Win rate tinggi (sampai 97%) datang dari target kecil. Satu kekalahan bisa menghapus puluhan kemenangan. Hasil sebelum biaya adalah angka utama di halaman ini; hasil setelah spread broker selalu tampil di sebelahnya.</li>
      <li><b className="text-[var(--ha-ink)]">Gold Grid menambah posisi saat harga melawan.</b> Hard stop wajib dipasang. Tanpa stop, satu tren kuat bisa menghabiskan akun.</li>
      <li>Harga dari Bybit XAUUSDT. Harga XAUUSD di brokermu bisa beda beberapa poin; ikuti jarak SL/TP, bukan angka persisnya. Jangan pakai engine scalping di Bybit: fee taker di sana membuat semua scalp di sini rugi.</li>
      <li>Engine berhenti membuka posisi baru 30 menit sebelum dan sesudah berita besar USD/EUR/GBP.</li>
      <li>Risiko per sinyal maksimal 1–2% saldo. Informasi edukasi, bukan saran investasi; keputusan dan kerugian sepenuhnya milikmu.</li>
    </ul>
    <label className="flex items-start gap-2 text-[13px]"><input type="checkbox" checked={ok} onChange={e => setOk(e.target.checked)} className="mt-1"/>Saya sudah membaca dan paham bahwa ini eksperimen berisiko tinggi.</label>
    <button type="button" disabled={!ok || busy} onClick={() => void accept()} className="ha-btn-primary">{busy && <Loader2 size={14} className="animate-spin"/>}Buka Gold Lab</button>
    {err && <p className="text-[12px] text-[var(--ha-bear)]">{err}</p>}
  </section>;
}

function SignalCard({ s, balance, riskPct, now }: { s: Row; balance: number; riskPct: number; now: number }) {
  const e = ENGINES[s.engine], long = s.side === "LONG";
  const grid = s.engine === "grid15" && s.levels && s.levels.length === 3;
  const step = grid ? Math.abs(s.levels![0] - s.levels![1]) : 0;
  const unit = grid ? lotFor(balance, riskPct, 7 * step) : lotFor(balance, riskPct, Math.abs(s.entry - s.stop));
  const age = Math.round((now - Date.parse(s.signal_at)) / 60000);
  return <article className="ha-panel space-y-3 p-4">
    <div className="flex flex-wrap items-center gap-2">
      <span className={"rounded-md px-2 py-0.5 text-[12px] font-bold " + (long ? "bg-[rgba(34,211,154,.14)] text-[var(--ha-bull)]" : "bg-[rgba(255,92,108,.14)] text-[var(--ha-bear)]")}>{s.side}</span>
      <span className="text-[14px] font-semibold">XAU · {e.name}</span>
      <span className="rounded-full bg-[var(--ha-raised)] px-2 py-0.5 text-[10px] text-[var(--ha-muted)]">{e.tf}</span>
      <span className="ml-auto text-[11px] text-[var(--ha-faint)]">{s.status === "PENDING" ? (grid || s.engine === "ny5" || s.engine === "h4" || s.engine === "d1" ? "masuk di harga pasar" : "menunggu limit") : "posisi berjalan"} · {age < 60 ? `${age} mnt lalu` : wib(s.signal_at)}</span>
    </div>
    {grid ? <div className="grid gap-2 sm:grid-cols-4">
      {s.levels!.map((lv, i) => <div key={i} className="rounded-lg bg-[var(--ha-raised)] px-3 py-2">
        <div className="text-[10px] uppercase tracking-wide text-[var(--ha-faint)]">Tahap {i + 1}{i === 0 ? " (pasar)" : " (limit)"}</div>
        <div className="font-mono text-[15px] font-semibold">{px(lv)}</div>
        <div className="text-[11px] text-[var(--ha-muted)]">{unit != null ? `${(unit * [1, 1, 2][i]).toFixed(2)} lot` : `${[1, 1, 2][i]} unit`}</div>
      </div>)}
      <div className="rounded-lg border border-[rgba(255,92,108,.35)] px-3 py-2">
        <div className="text-[10px] uppercase tracking-wide text-[var(--ha-bear)]">Hard stop (semua tahap)</div>
        <div className="font-mono text-[15px] font-semibold">{px(s.stop)}</div>
        <div className="text-[11px] text-[var(--ha-muted)]">TP: rata-rata ± {(0.25 * step).toFixed(2)}</div>
      </div>
    </div> : <div className="grid grid-cols-3 gap-2">
      {[["Entry", s.entry, ""], ["Stop loss", s.stop, "text-[var(--ha-bear)]"], ["Target", s.target, "text-[var(--ha-bull)]"]].map(([k, v, c]) =>
        <div key={k as string} className="rounded-lg bg-[var(--ha-raised)] px-3 py-2"><div className="text-[10px] uppercase tracking-wide text-[var(--ha-faint)]">{k as string}</div>
          <div className={"font-mono text-[15px] font-semibold " + c}>{v == null ? "trailing" : px(v as number)}</div></div>)}
    </div>}
    <p className="text-[11px] leading-5 text-[var(--ha-faint)]">
      {grid ? `Saat harga menyentuh tahap 2 dan 3, TP turun ke rata-rata baru + 0,25 langkah. Lot di atas = risiko ${riskPct}% saldo bila hard stop kena dengan ketiga tahap terisi. Maksimal 24 jam.`
        : unit != null ? `Ukuran untuk risiko ${riskPct}% saldo: ${unit.toFixed(2)} lot XAUUSD (1 lot = 100 oz).` : "Isi saldo di atas untuk saran lot."}
    </p>
  </article>;
}

export default function GoldLab() {
  const account = useAccount();
  const [optin, setOptin] = useState<{ push: boolean } | false | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [balance, setBalance] = useState(1000), [riskPct, setRiskPct] = useState(1);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    const db = createClient();
    const uid = account?.userId ?? (await db.auth.getUser()).data.user?.id;
    const [{ data: o }, { data }] = await Promise.all([
      uid ? db.from("ha_gold_lab_optin").select("push").eq("user_id", uid).maybeSingle() : Promise.resolve({ data: null }),
      db.from("ha_gold_lab_signals").select("id,engine,side,signal_at,entry,stop,target,levels,status,filled_at,closed_at,exit_price,exit_reason,gross_r,net_r")
        .order("signal_at", { ascending: false }).limit(1000),
    ]);
    setOptin(o ? { push: Boolean((o as { push: boolean }).push) } : false);
    setRows((data ?? []) as Row[]);
  }, [account?.userId]);
  useEffect(() => {
    const t = window.setTimeout(() => {
      void load();
      try { const b = Number(localStorage.getItem("ha_gold_bal")), r = Number(localStorage.getItem("ha_gold_risk")); if (b > 0) setBalance(b); if (r > 0) setRiskPct(r); } catch { /* storage off */ }
    }, 0);
    const i = window.setInterval(() => { setNow(Date.now()); void load(); }, 60_000);
    return () => { window.clearTimeout(t); window.clearInterval(i); };
  }, [load]);
  const saveBal = (b: number, r: number) => { setBalance(b); setRiskPct(r); try { localStorage.setItem("ha_gold_bal", String(b)); localStorage.setItem("ha_gold_risk", String(r)); } catch { /* ignore */ } };

  const live = useMemo(() => (rows ?? []).filter(r => r.status === "PENDING" || r.status === "OPEN"), [rows]);
  const closed = useMemo(() => (rows ?? []).filter(r => (r.status === "WIN" || r.status === "LOSS") && r.gross_r != null), [rows]);
  const stats = useMemo(() => ORDER.map(e => {
    const xs = closed.filter(r => r.engine === e), n = xs.length;
    const g = xs.map(r => Number(r.gross_r)), nt = xs.map(r => Number(r.net_r ?? r.gross_r));
    return { e, n, wrG: n ? Math.round(100 * g.filter(v => v > 0).length / n) : 0, avgG: n ? g.reduce((a, b) => a + b, 0) / n : 0,
      wrN: n ? Math.round(100 * nt.filter(v => v > 0).length / n) : 0, avgN: n ? nt.reduce((a, b) => a + b, 0) / n : 0, sumG: g.reduce((a, b) => a + b, 0), sumN: nt.reduce((a, b) => a + b, 0) };
  }), [closed]);

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex flex-wrap items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div className="min-w-0 flex-1">
        <h1 className="flex items-center gap-2 text-[18px] font-semibold tracking-tight">Gold Lab <span className="rounded-full bg-[rgba(245,185,66,.14)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--ha-warn)]">eksperimental</span></h1>
        <p className="text-[11px] text-[var(--ha-faint)]">Sinyal XAU dari 6 engine riset, termasuk scalping M5/M15 dan Gold Grid</p>
      </div>
    </header>
    <div className="mx-auto max-w-[1100px] space-y-5 px-4 py-6 lg:px-6">
      {optin === null ? <div className="ha-skeleton h-40 rounded-xl"/> : !optin ? <OptIn onDone={() => void load()}/> : <>
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[rgba(245,185,66,.3)] bg-[rgba(245,185,66,.06)] px-4 py-3 text-[12px] leading-5 text-[var(--ha-muted)]">
          <AlertTriangle size={16} className="shrink-0 text-[var(--ha-warn)]"/>
          <span className="min-w-[220px] flex-1">Eksperimen. Angka besar = sebelum biaya; angka kecil = setelah spread broker XAUUSD. Pasang stop di setiap sinyal, risiko maks 1–2% per sinyal.</span>
        </div>

        <section className="ha-panel flex flex-wrap items-end gap-3 p-4">
          <label className="text-[11px] text-[var(--ha-faint)]">Saldo (USD)<input type="number" min={0} value={balance} onChange={e => saveBal(Number(e.target.value), riskPct)} className="ha-input mt-1 w-32"/></label>
          <div className="text-[11px] text-[var(--ha-faint)]">Risiko per sinyal<div className="ha-seg mt-1">{[0.5, 1, 2].map(r => <button key={r} type="button" aria-pressed={riskPct === r} onClick={() => saveBal(balance, r)}>{r}%</button>)}</div></div>
          <p className="min-w-[200px] flex-1 text-[11px] leading-5 text-[var(--ha-faint)]">Saran lot dihitung dari jarak stop. Broker dengan minimum 0,01 lot butuh saldo cukup; kalau saran lot 0,00, lewati sinyal itu.</p>
        </section>

        <section className="space-y-3">
          <h2 className="text-[12px] font-semibold uppercase tracking-[.12em] text-[var(--ha-faint)]">Sinyal aktif ({live.length})</h2>
          {rows === null ? <div className="ha-skeleton h-28 rounded-xl"/> : !live.length
            ? <div className="ha-panel px-6 py-10 text-center text-[13px] text-[var(--ha-muted)]"><FlaskConical size={24} className="mx-auto mb-2 text-[var(--ha-cyan)]"/>Belum ada sinyal aktif. Engine memeriksa pasar setiap 5 menit.</div>
            : live.map(s => <SignalCard key={s.id} s={s} balance={balance} riskPct={riskPct} now={now}/>)}
        </section>

        <div className="ha-panel flex flex-wrap items-center gap-3 p-4">
          <BellRing size={18} className="text-[var(--ha-cyan)]"/>
          <p className="min-w-[220px] flex-1 text-[13px] text-[var(--ha-muted)]">Notifikasi Gold Lab terkirim ke perangkat yang notifikasinya aktif. Scalp bisa terbit beberapa kali sehari.</p>
          <PushToggle compact/>
        </div>

        <section className="space-y-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[.12em] text-[var(--ha-faint)]">Track record live</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {stats.map(s => <div key={s.e} className="ha-panel p-4">
              <div className="flex items-center gap-2"><span className="text-[13px] font-semibold">{ENGINES[s.e].name}</span><span className="ml-auto text-[11px] text-[var(--ha-faint)]">{s.n} selesai</span></div>
              {s.n ? <>
                <div className="mt-2 flex items-baseline gap-3"><span className="text-[26px] font-semibold">{s.wrG}%</span><span className={"text-[15px] font-semibold " + tone(s.avgG)}>{r2(s.avgG)}/sinyal</span></div>
                <div className="text-[11px] text-[var(--ha-faint)]">Sebelum biaya · total {r2(s.sumG)}</div>
                <div className="mt-1 text-[11px] text-[var(--ha-muted)]">Setelah spread broker: WR {s.wrN}% · <span className={tone(s.avgN)}>{r2(s.avgN)}/sinyal</span> · total {r2(s.sumN)}</div>
              </> : <p className="mt-2 text-[12px] text-[var(--ha-faint)]">Belum ada sinyal selesai.</p>}
            </div>)}
          </div>
        </section>

        <section className="space-y-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[.12em] text-[var(--ha-faint)]">Hasil backtest (9 Mar – 9 Des 2026)</h2>
          <div className="overflow-x-auto rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)]">
            <table className="w-full min-w-[640px] text-[12px]">
              <thead className="text-left text-[10px] uppercase tracking-wide text-[var(--ha-faint)]"><tr className="border-b border-[var(--ha-line)]">
                <th className="px-3 py-2">Engine</th><th className="px-3 py-2">Sinyal/hari</th><th className="px-3 py-2">WR sebelum biaya</th><th className="px-3 py-2">Rata-rata sebelum biaya</th><th className="px-3 py-2 text-[var(--ha-faint)]">Setelah spread broker</th></tr></thead>
              <tbody className="divide-y divide-[var(--ha-line)]">
                {ORDER.map(e => { const b = BACKTEST[e]; return <tr key={e}>
                  <td className="px-3 py-2"><div className="font-medium">{ENGINES[e].name}</div><div className="text-[10px] text-[var(--ha-faint)]">{ENGINES[e].style}</div></td>
                  <td className="px-3 py-2 font-mono">{b.perDay}</td>
                  <td className="px-3 py-2 font-mono text-[14px] font-semibold">{b.wrG}%</td>
                  <td className={"px-3 py-2 font-mono text-[14px] font-semibold " + tone(b.avgG)}>{r2(b.avgG)}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-[var(--ha-muted)]">WR {b.wrN}% · <span className={tone(b.avgN)}>{r2(b.avgN)}</span></td>
                </tr>; })}
              </tbody>
            </table>
          </div>
          <p className="text-[11px] leading-5 text-[var(--ha-faint)]">Replay kode engine yang sama dengan data 1 menit Bybit XAUUSDT, satu posisi per engine. R = jarak stop (Gold Grid: kerugian penuh 3 tahap di hard stop). Spread broker diasumsikan 0,005% per sisi + slippage 0,002% + swap 0,005% per 8 jam; brokermu bisa lebih mahal. Hasil masa lalu tidak menjamin hasil berikutnya.</p>
        </section>

        <section className="space-y-2">
          <h2 className="text-[12px] font-semibold uppercase tracking-[.12em] text-[var(--ha-faint)]">Riwayat terbaru</h2>
          {!closed.length ? <p className="text-[12px] text-[var(--ha-faint)]">Belum ada.</p> :
            <ol className="divide-y divide-[var(--ha-line)] overflow-hidden rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)]">
              {closed.slice(0, 30).map(r => <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-2 text-[12px]">
                <span className={"w-12 font-bold " + (r.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{r.side}</span>
                <span className="min-w-[140px] flex-1">{ENGINES[r.engine].name}</span>
                <span className="text-[var(--ha-faint)]">{wib(r.closed_at ?? r.signal_at)}</span>
                <span className="font-mono">{px(r.entry)} → {px(r.exit_price)}</span>
                <span className={"w-16 text-right font-mono font-semibold " + tone(Number(r.gross_r))}>{r2(Number(r.gross_r))}</span>
                <span className={"w-20 text-right font-mono text-[10px] " + tone(Number(r.net_r))}>net {r2(Number(r.net_r))}</span>
              </li>)}
            </ol>}
        </section>

        <button type="button" onClick={() => void createClient().rpc("ha_gold_lab_set_optin", { p_on: !optin.push, p_push: !optin.push }).then(() => load())} className="text-[11px] text-[var(--ha-faint)] underline">{optin.push ? "Matikan notifikasi Gold Lab" : "Nyalakan lagi notifikasi Gold Lab"}</button>
      </>}
    </div>
  </main>;
}
