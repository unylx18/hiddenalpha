"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BellRing, Check, Loader2, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Prefs = { move_pct: number | null; funding_on: boolean; market_on: boolean };
const DEFAULTS: Prefs = { move_pct: 5, funding_on: true, market_on: true };
const MOVE_OPTIONS: [number | null, string][] = [[null, "Mati"], [3, "±3%"], [5, "±5%"], [10, "±10%"], [20, "±20%"]];

/**
 * Telegram alert settings for Radar favourites. The server checks every 10 minutes and sends
 * each alert at most once per day per coin and direction, so this stays quiet by design.
 */
export default function RadarAlertsPanel({ favorites, enabled = false }: { favorites: number; enabled?: boolean }) {
  const [userId, setUserId] = useState<string | null>(null);
  const [linked, setLinked] = useState<{ username: string | null } | null | undefined>(undefined);
  const [prefs, setPrefs] = useState<Prefs>(DEFAULTS);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const db = createClient();
      const { data: { user } } = await db.auth.getUser();
      if (!alive || !user) { setLinked(null); return; }
      setUserId(user.id);
      const [tg, p] = await Promise.all([
        db.from("telegram_links").select("username").eq("user_id", user.id).maybeSingle(),
        db.from("ha_alert_prefs").select("move_pct,funding_on,market_on").eq("user_id", user.id).maybeSingle(),
      ]);
      if (!alive) return;
      setLinked(tg.data ? { username: tg.data.username } : null);
      if (p.data) setPrefs({ move_pct: p.data.move_pct === null ? null : Number(p.data.move_pct), funding_on: p.data.funding_on, market_on: p.data.market_on });
    })().catch(() => { if (alive) setLinked(null); });
    return () => { alive = false; };
  }, []);

  async function update(patch: Partial<Prefs>) {
    if (!userId) return;
    const next = { ...prefs, ...patch };
    setPrefs(next);
    setSaving(true); setSaved(false);
    const { error } = await createClient().from("ha_alert_prefs")
      .upsert({ user_id: userId, ...next, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    setSaving(false);
    if (!error) { setSaved(true); window.setTimeout(() => setSaved(false), 1800); }
  }

  const off = !linked;
  return <section className="ha-panel p-4" aria-labelledby="radar-alerts-title">
    <div className="flex flex-wrap items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]"><BellRing size={17}/></span>
      <div className="min-w-[220px] flex-1">
        <h2 id="radar-alerts-title" className="text-[14px] font-semibold">Alert Telegram untuk favorit</h2>
        <p className="mt-0.5 text-[12px] leading-5 text-[var(--ha-muted)]">
          {linked === undefined ? "Memeriksa koneksi Telegram…"
            : linked ? <>Terkirim ke {linked.username ? `@${linked.username}` : "Telegram kamu"} · berlaku untuk {favorites} koin favorit. Maksimal satu alert per koin per hari.</>
            : enabled
              ? <>Tandai koin dengan ☆, lalu hubungkan Telegram supaya kamu dikabari saat koin itu bergerak tajam atau funding-nya ekstrem.</>
              : <>Alert Telegram belum diaktifkan. Favorit tetap tersimpan di akun ini.</>}
        </p>
      </div>
      {enabled && linked === null && <Link href="/account" className="ha-btn-primary"><Send size={14}/> Hubungkan Telegram</Link>}
      {(saving || saved) && <span className="flex items-center gap-1 text-[12px] text-[var(--ha-muted)]">
        {saving ? <Loader2 size={13} className="animate-spin"/> : <Check size={13} className="text-[var(--ha-bull)]"/>}{saving ? "Menyimpan" : "Tersimpan"}</span>}
    </div>

    <fieldset disabled={off} className={"mt-4 grid gap-3 sm:grid-cols-3 " + (off ? "opacity-50" : "")}>
      <div>
        <p className="mb-1.5 text-[11px] uppercase tracking-[.08em] text-[var(--ha-faint)]">Bergerak 24 jam</p>
        <div className="ha-seg" role="radiogroup" aria-label="Ambang pergerakan 24 jam">
          {MOVE_OPTIONS.map(([v, label]) => <button key={label} type="button" role="radio" aria-checked={prefs.move_pct === v} aria-pressed={prefs.move_pct === v}
            onClick={() => void update({ move_pct: v })}>{label}</button>)}
        </div>
      </div>
      <Toggle label="Funding ekstrem" hint="≥ 0,05% per 8 jam" on={prefs.funding_on} onChange={v => void update({ funding_on: v })}/>
      <Toggle label="Pasar bergejolak" hint="BTC bergerak ≥ 5% dalam 24 jam" on={prefs.market_on} onChange={v => void update({ market_on: v })}/>
    </fieldset>
    <p className="mt-3 text-[11px] text-[var(--ha-faint)]">Alert ini data pasar, bukan sinyal beli atau jual. Sinyal dari engine dikirim terpisah ke Telegram yang sama.</p>
  </section>;
}

function Toggle({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return <label className="flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-[var(--ha-line)] bg-[var(--ha-bg)] px-3 py-2">
    <span><span className="block text-[13px] font-medium">{label}</span><span className="block text-[11px] text-[var(--ha-faint)]">{hint}</span></span>
    <input type="checkbox" checked={on} onChange={e => onChange(e.target.checked)} className="h-4 w-4 accent-[var(--ha-cyan)]"/>
  </label>;
}
