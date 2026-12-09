"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, BellRing, CalendarClock, Loader2, Pencil, Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAccount } from "@/components/account/account-context";
import PushToggle from "@/components/account/push-toggle";

export type EconEvent = { id: string; starts_at: string; currency: string; title: string; impact: "high" | "medium" | "low";
  forecast: string | null; previous: string | null; actual: string | null; note: string | null; source: string };

const ZONES = [{ id: "Asia/Jakarta", label: "WIB" }, { id: "Asia/Makassar", label: "WITA" }, { id: "Asia/Jayapura", label: "WIT" }] as const;
const IMPACT: Record<EconEvent["impact"], { label: string; tone: string }> = {
  high: { label: "Tinggi", tone: "bg-[rgba(255,92,108,.15)] text-[var(--ha-bear)]" },
  medium: { label: "Sedang", tone: "bg-[rgba(245,185,66,.14)] text-[var(--ha-warn)]" },
  low: { label: "Rendah", tone: "bg-[var(--ha-raised)] text-[var(--ha-muted)]" },
};
const FLAG: Record<string, string> = { USD: "🇺🇸", EUR: "🇪🇺", GBP: "🇬🇧", JPY: "🇯🇵", CNY: "🇨🇳", AUD: "🇦🇺", CAD: "🇨🇦", CHF: "🇨🇭", NZD: "🇳🇿", IDR: "🇮🇩" };

function untilText(ms: number) {
  if (ms <= 0) return "sudah rilis";
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m} menit lagi`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} jam ${m % 60} mnt lagi`;
  return `${Math.round(h / 24)} hari lagi`;
}
const toLocalInput = (iso: string, tz: string) => {
  const d = new Date(iso);
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};
/** "2026-12-10T21:30" in a fixed-offset Indonesian zone -> ISO UTC. */
const fromLocalInput = (v: string, tz: string) => {
  const off = tz === "Asia/Jakarta" ? 7 : tz === "Asia/Makassar" ? 8 : 9;
  return new Date(Date.parse(v + ":00Z") - off * 3600_000).toISOString();
};

function Editor({ tz, event, onDone }: { tz: string; event: EconEvent | null; onDone: () => void }) {
  const [when, setWhen] = useState(event ? toLocalInput(event.starts_at, tz) : "");
  const [title, setTitle] = useState(event?.title ?? ""), [currency, setCurrency] = useState(event?.currency ?? "USD");
  const [impact, setImpact] = useState<EconEvent["impact"]>(event?.impact ?? "high");
  const [forecast, setForecast] = useState(event?.forecast ?? ""), [previous, setPrevious] = useState(event?.previous ?? ""), [actual, setActual] = useState(event?.actual ?? "");
  const [busy, setBusy] = useState(false), [err, setErr] = useState("");
  async function save() {
    if (!when || title.trim().length < 3) { setErr("Isi waktu dan judul."); return; }
    setBusy(true); setErr("");
    const row = { starts_at: fromLocalInput(when, tz), title: title.trim(), currency: currency.toUpperCase().slice(0, 3), impact,
      forecast: forecast.trim() || null, previous: previous.trim() || null, actual: actual.trim() || null, updated_at: new Date().toISOString() };
    const db = createClient().from("ha_econ_events");
    const { error } = event ? await db.update(row).eq("id", event.id) : await db.insert({ ...row, source: "admin" });
    setBusy(false);
    if (error) { setErr(error.message); return; }
    onDone();
  }
  return <div className="ha-panel grid gap-2 p-4 sm:grid-cols-6">
    <label className="text-[11px] text-[var(--ha-faint)] sm:col-span-2">Waktu ({ZONES.find(z => z.id === tz)?.label})
      <input type="datetime-local" value={when} onChange={e => setWhen(e.target.value)} className="ha-input mt-1 w-full"/></label>
    <label className="text-[11px] text-[var(--ha-faint)] sm:col-span-3">Judul
      <input value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="mis. CPI AS (inflasi) Desember" className="ha-input mt-1 w-full"/></label>
    <label className="text-[11px] text-[var(--ha-faint)]">Mata uang
      <input value={currency} onChange={e => setCurrency(e.target.value)} maxLength={3} className="ha-input mt-1 w-full uppercase"/></label>
    <div className="ha-seg sm:col-span-2">{(["high", "medium", "low"] as const).map(x => <button key={x} type="button" aria-pressed={impact === x} onClick={() => setImpact(x)}>{IMPACT[x].label}</button>)}</div>
    <input value={forecast} onChange={e => setForecast(e.target.value)} placeholder="Perkiraan" className="ha-input"/>
    <input value={previous} onChange={e => setPrevious(e.target.value)} placeholder="Sebelumnya" className="ha-input"/>
    <input value={actual} onChange={e => setActual(e.target.value)} placeholder="Aktual" className="ha-input"/>
    <div className="flex items-center gap-2"><button type="button" onClick={onDone} className="ha-btn-ghost">Batal</button>
      <button type="button" onClick={() => void save()} disabled={busy} className="ha-btn-primary">{busy && <Loader2 size={14} className="animate-spin"/>}Simpan</button></div>
    {err && <p className="text-[12px] text-[var(--ha-bear)] sm:col-span-6">{err}</p>}
  </div>;
}

export default function EconCalendar() {
  const account = useAccount();
  const admin = Boolean(account?.isAdmin);
  const [tz, setTz] = useState<string>("Asia/Jakarta");
  const [onlyHigh, setOnlyHigh] = useState(true);
  const [rows, setRows] = useState<EconEvent[] | null>(null);
  const [editing, setEditing] = useState<EconEvent | "new" | null>(null);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setTimeout(() => {
      try { const z = localStorage.getItem("ha_tz"); if (z && ZONES.some(x => x.id === z)) setTz(z); else if (Intl.DateTimeFormat().resolvedOptions().timeZone === "Asia/Makassar") setTz("Asia/Makassar"); } catch { /* storage off */ }
    }, 0);
    const i = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => { window.clearTimeout(t); window.clearInterval(i); };
  }, []);
  const load = useCallback(async () => {
    const from = new Date(Date.now() - 2 * 86400_000).toISOString(), to = new Date(Date.now() + 45 * 86400_000).toISOString();
    const { data } = await createClient().from("ha_econ_events").select("id,starts_at,currency,title,impact,forecast,previous,actual,note,source")
      .gte("starts_at", from).lte("starts_at", to).order("starts_at");
    setRows((data ?? []) as EconEvent[]);
  }, []);
  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);
  const pickTz = (z: string) => { setTz(z); try { localStorage.setItem("ha_tz", z); } catch { /* ignore */ } };

  const shown = useMemo(() => (rows ?? []).filter(r => !onlyHigh || r.impact === "high"), [rows, onlyHigh]);
  const next = shown.find(r => Date.parse(r.starts_at) > now - 15 * 60_000);
  const zl = ZONES.find(z => z.id === tz)?.label ?? "WIB";
  const dayKey = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const groups = useMemo(() => {
    const m = new Map<string, EconEvent[]>();
    for (const r of shown) { const k = dayKey(r.starts_at); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, tz]);

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex flex-wrap items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div className="min-w-0 flex-1">
        <h1 className="text-[18px] font-semibold tracking-tight">Kalender Ekonomi</h1>
        <p className="text-[11px] text-[var(--ha-faint)]">Rilis berdampak besar yang sering menggerakkan BTC, gold dan dolar</p>
      </div>
      <div className="ha-seg">{ZONES.map(z => <button key={z.id} type="button" aria-pressed={tz === z.id} onClick={() => pickTz(z.id)}>{z.label}</button>)}</div>
      <div className="ha-seg"><button type="button" aria-pressed={onlyHigh} onClick={() => setOnlyHigh(true)}>Dampak tinggi</button><button type="button" aria-pressed={!onlyHigh} onClick={() => setOnlyHigh(false)}>Semua</button></div>
    </header>
    <div className="mx-auto max-w-[1000px] space-y-5 px-4 py-6 lg:px-6">
      {next && <section className="relative overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(100%_140%_at_100%_0%,rgba(255,92,108,.14),transparent_55%),var(--ha-surface)] p-5">
        <div className="flex flex-wrap items-center gap-4">
          <span className="grid h-12 w-12 place-items-center rounded-2xl bg-[rgba(255,92,108,.14)] text-[var(--ha-bear)]"><AlertTriangle size={22}/></span>
          <div className="min-w-[220px] flex-1">
            <div className="text-[11px] font-semibold uppercase tracking-[.14em] text-[var(--ha-faint)]">Berikutnya · {untilText(Date.parse(next.starts_at) - now)}</div>
            <div className="mt-1 text-[17px] font-semibold">{FLAG[next.currency] ?? ""} {next.title}</div>
            <div className="text-[13px] text-[var(--ha-muted)]">{dayKey(next.starts_at)} · {new Date(next.starts_at).toLocaleTimeString("id-ID", { timeZone: tz, hour: "2-digit", minute: "2-digit" })} {zl}</div>
          </div>
        </div>
        <p className="mt-3 text-[12px] leading-5 text-[var(--ha-muted)]">Sekitar rilis besar, spread melebar dan harga bisa menembus stop dengan slippage. Banyak trader mengecilkan posisi atau menunggu 15–30 menit setelah rilis.</p>
      </section>}

      <div className="ha-panel flex flex-wrap items-center gap-3 p-4">
        <BellRing size={18} className="text-[var(--ha-cyan)]"/>
        <p className="min-w-[220px] flex-1 text-[13px] text-[var(--ha-muted)]">Aktifkan notifikasi untuk pengingat otomatis 30 menit sebelum setiap rilis berdampak tinggi.</p>
        <PushToggle compact/>
      </div>

      {admin && (editing ? <Editor tz={tz} event={editing === "new" ? null : editing} onDone={() => { setEditing(null); void load(); }}/>
        : <button type="button" onClick={() => setEditing("new")} className="ha-btn-primary"><Plus size={15}/>Tambah rilis</button>)}

      {rows === null ? <div className="space-y-2">{[0, 1, 2].map(i => <div key={i} className="ha-skeleton h-16 rounded-xl"/>)}</div>
        : !groups.length ? <div className="ha-panel px-6 py-12 text-center text-[13px] text-[var(--ha-muted)]"><CalendarClock size={26} className="mx-auto mb-2 text-[var(--ha-cyan)]"/>Belum ada rilis terjadwal di rentang ini.</div>
        : groups.map(([day, list]) => <section key={day}>
          <h2 className="mb-2 text-[12px] font-semibold uppercase tracking-[.12em] text-[var(--ha-faint)]">{day}</h2>
          <ol className="divide-y divide-[var(--ha-line)] overflow-hidden rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)]">
            {list.map(r => {
              const t = Date.parse(r.starts_at), past = t < now;
              return <li key={r.id} className={"flex flex-wrap items-center gap-3 px-4 py-3 " + (past ? "opacity-60" : "")}>
                <div className="w-16 shrink-0 font-mono text-[14px] font-semibold">{new Date(r.starts_at).toLocaleTimeString("id-ID", { timeZone: tz, hour: "2-digit", minute: "2-digit" })}</div>
                <div className="w-14 shrink-0 text-[13px]">{FLAG[r.currency] ?? ""} {r.currency}</div>
                <div className="min-w-[200px] flex-1">
                  <div className="text-[14px] font-medium leading-snug">{r.title}</div>
                  {r.note && <div className="text-[11px] text-[var(--ha-faint)]">{r.note}</div>}
                </div>
                <span className={"rounded-full px-2 py-0.5 text-[10px] font-semibold " + IMPACT[r.impact].tone}>{IMPACT[r.impact].label}</span>
                <div className="grid grid-cols-3 gap-3 text-right text-[11px] text-[var(--ha-faint)]">
                  <span>Aktual<b className="block text-[13px] text-[var(--ha-ink)]">{r.actual ?? "—"}</b></span>
                  <span>Perkiraan<b className="block text-[13px] text-[var(--ha-muted)]">{r.forecast ?? "—"}</b></span>
                  <span>Sebelumnya<b className="block text-[13px] text-[var(--ha-muted)]">{r.previous ?? "—"}</b></span>
                </div>
                {!past && <span className="w-full text-[11px] text-[var(--ha-cyan)] sm:w-auto">{untilText(t - now)}</span>}
                {admin && <button type="button" onClick={() => setEditing(r)} className="ha-btn-ghost" aria-label="Ubah"><Pencil size={13}/></button>}
              </li>;
            })}
          </ol>
        </section>)}
      <p className="text-[11px] leading-5 text-[var(--ha-faint)]">Jadwal FOMC dari federalreserve.gov dan jadwal CPI/NFP dari bls.gov; jadwal bisa berubah. Angka perkiraan dan aktual diisi admin. Informasi ini edukasi, bukan saran investasi.</p>
    </div>
  </main>;
}
