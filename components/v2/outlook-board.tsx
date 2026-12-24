"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CalendarDays, ImagePlus, Loader2, MessageCircle, Minus, Pencil, Plus, Telescope, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useAccount } from "@/components/account/account-context";
import type { MarketPulse } from "@/lib/trading/v2/market-pulse";
import CoinIcon from "./coin-icon";
import RichText from "./rich-text";
import { signedUrl, uploadContent } from "./content-upload";

type Bias = "bullish" | "bearish" | "netral";
type Horizon = "harian" | "mingguan" | "bulanan";
type Outlook = { id: string; title: string; bias: Bias; horizon: Horizon; symbols: string[]; summary: string | null; body: string;
  image_path: string | null; published: boolean; published_at: string };
const BIAS: Record<Bias, { label: string; tone: string; icon: typeof ArrowUpRight }> = {
  bullish: { label: "Bullish", tone: "border-[rgba(31,196,127,.4)] bg-[var(--ha-bull-soft)] text-[var(--ha-bull)]", icon: ArrowUpRight },
  bearish: { label: "Bearish", tone: "border-[rgba(240,80,92,.4)] bg-[var(--ha-bear-soft)] text-[var(--ha-bear)]", icon: ArrowDownRight },
  netral: { label: "Netral", tone: "border-[var(--ha-line-strong)] bg-[var(--ha-raised)] text-[var(--ha-muted)]", icon: Minus },
};
const when = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const short = (iso: string) => new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

function BiasBadge({ bias, big }: { bias: Bias; big?: boolean }) {
  const b = BIAS[bias], Icon = b.icon;
  return <span className={"inline-flex items-center gap-1 rounded-full border font-semibold " + b.tone + (big ? " px-3 py-1 text-[12px]" : " px-2 py-0.5 text-[11px]")}><Icon size={big ? 14 : 12}/>{b.label}</span>;
}

function Cover({ path, className }: { path: string | null; className: string }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let alive = true; if (path) signedUrl(path).then(u => { if (alive) setUrl(u); }); return () => { alive = false; }; }, [path]);
  if (!path) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return url ? <img src={url} alt="" className={className}/> : <div className={"ha-skeleton " + className}/>;
}

/** Live market mood from the same data as Radar. */
function MarketNow() {
  const [p, setP] = useState<MarketPulse | null>(null);
  useEffect(() => {
    let alive = true;
    const get = () => fetch("/api/public/pulse").then(r => r.json()).then(j => { if (alive && j.success) setP(j.pulse); }).catch(() => null);
    void get(); const t = window.setInterval(get, 60_000);
    return () => { alive = false; window.clearInterval(t); };
  }, []);
  const mood = p?.mood === "risk-on" ? { label: "Risk-on", tone: "text-[var(--ha-bull)]" } : p?.mood === "risk-off" ? { label: "Risk-off", tone: "text-[var(--ha-bear)]" } : { label: "Campuran", tone: "text-[var(--ha-warn)]" };
  return <section className="relative overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(120%_140%_at_0%_0%,rgba(34,200,245,.14),transparent_55%),var(--ha-surface)] p-5">
    <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.16em] text-[var(--ha-faint)]"><Activity size={13} className="text-[var(--ha-cyan)]"/>Kondisi pasar sekarang<span className="ha-live-dot ml-1"/></div>
    {p ? <div className="mt-2 grid gap-4 md:grid-cols-[1.4fr_1fr]">
      <div>
        <div className={"text-[26px] font-bold tracking-tight " + mood.tone}>{mood.label}</div>
        <p className="mt-1 text-[15px] font-medium">{p.headline}</p>
        <p className="mt-1 text-[13px] leading-6 text-[var(--ha-muted)]">{p.detail}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[["BTC 24 jam", p.btcChange === null ? "—" : `${p.btcChange > 0 ? "+" : ""}${p.btcChange.toFixed(2)}%`, (p.btcChange ?? 0) >= 0],
          ["Koin naik", `${Math.round(p.breadth * 100)}%`, p.breadth >= 0.5],
          ["Rata-rata 24 jam", `${p.weightedChange > 0 ? "+" : ""}${p.weightedChange.toFixed(2)}%`, p.weightedChange >= 0],
          ["Funding ekstrem", `${p.extremeFunding} koin`, p.extremeFunding < 10]].map(([k, v, up]) =>
          <div key={String(k)} className="rounded-xl border border-[var(--ha-line)] bg-[rgba(3,9,15,.45)] px-3 py-2">
            <div className="text-[10px] uppercase tracking-[.12em] text-[var(--ha-faint)]">{k}</div>
            <div className={"text-[17px] font-bold tabular-nums " + (up ? "text-[var(--ha-ink)]" : "text-[var(--ha-bear)]")}>{v}</div>
          </div>)}
      </div>
    </div> : <div className="ha-skeleton mt-3 h-20 w-full"/>}
  </section>;
}

/** Starter structure for an outlook: what readers look for, in the order they look for it. */
const TEMPLATE = `# Gambaran besar
Tulis 2–3 kalimat: arah tren utama dan kenapa. Contoh: BTC masih di bawah EMA200 harian, jadi tren besar turun selama belum close di atas **62.000**.

# Level penting
- Resistance: **61.500**, lalu **63.000**
- Support: **58.700**, lalu **56.000**

# Skenario
- **Bullish:** close 4 jam di atas 61.500 → peluang ke 63.000
- **Bearish:** gagal bertahan di 58.700 → buka jalan ke 56.000

# Yang perlu dipantau
- Jadwal data ekonomi (CPI, FOMC) dengan jam WIB
- Funding / sentimen yang mulai ekstrem

> Rencana: tunggu konfirmasi di level, risiko maksimal 1% per trade.`;

function Editor({ initial, onClose, onSaved }: { initial: Outlook | null; onClose: () => void; onSaved: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? ""), [bias, setBias] = useState<Bias>(initial?.bias ?? "netral"), [horizon, setHorizon] = useState<Horizon>(initial?.horizon ?? "mingguan");
  const [symbols, setSymbols] = useState((initial?.symbols ?? []).map(s => s.replace(/USDT$/, "")).join(", ")), [summary, setSummary] = useState(initial?.summary ?? ""), [body, setBody] = useState(initial?.body ?? "");
  const [image, setImage] = useState<File | null>(null), [published, setPublished] = useState(initial?.published ?? true);
  const [tier, setTier] = useState<"vip" | "vvip">((initial as { tier?: "vip" | "vvip" } | null)?.tier ?? "vip");
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function save() {
    setBusy(true); setError("");
    try {
      const image_path = image ? await uploadContent("outlook", image) : initial?.image_path ?? null;
      const row = { tier, title: title.trim(), bias, horizon, summary: summary.trim() || null, body: body.trim(), image_path, published, updated_at: new Date().toISOString(),
        symbols: symbols.split(/[\s,]+/).map(s => s.trim().toUpperCase().replace(/[^A-Z0-9]/g, "")).filter(Boolean).map(s => s.endsWith("USDT") || /^[A-Z]{6}$/.test(s) ? s : `${s}USDT`).slice(0, 12) };
      const db = createClient();
      const { error: e } = initial ? await db.from("ha_outlooks").update(row).eq("id", initial.id) : await db.from("ha_outlooks").insert(row);
      if (e) throw new Error(e.message);
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : "Gagal menyimpan"); }
    setBusy(false);
  }
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Tulis outlook">
    <div className="w-full max-w-2xl space-y-3 rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-5">
      <div className="flex items-center"><h2 className="text-[16px] font-semibold">{initial ? "Ubah outlook" : "Tulis outlook"}</h2>
        <button type="button" onClick={onClose} className="ml-auto rounded-lg p-1.5 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]" aria-label="Tutup"><X size={18}/></button></div>
      <input value={title} onChange={e => setTitle(e.target.value)} placeholder="Judul, mis. BTC siap lanjut ke 110k?" className="ha-input w-full"/>
      <div className="flex flex-wrap gap-2">
        <div className="ha-seg">{(Object.keys(BIAS) as Bias[]).map(b => <button key={b} type="button" aria-pressed={bias === b} onClick={() => setBias(b)}>{BIAS[b].label}</button>)}</div>
        <div className="ha-seg">{(["harian", "mingguan", "bulanan"] as Horizon[]).map(h => <button key={h} type="button" aria-pressed={horizon === h} onClick={() => setHorizon(h)}>{h[0].toUpperCase() + h.slice(1)}</button>)}</div>
        <div className="ha-seg" title="Siapa yang bisa membaca">{(["vip", "vvip"] as const).map(x => <button key={x} type="button" aria-pressed={tier === x} onClick={() => setTier(x)}>{x === "vip" ? "VIP + VVIP" : "Khusus VVIP"}</button>)}</div>
      </div>
      <input value={symbols} onChange={e => setSymbols(e.target.value)} placeholder="Koin terkait, mis. BTC, ETH, SOL" className="ha-input w-full"/>
      <textarea value={summary} onChange={e => setSummary(e.target.value.slice(0, 400))} rows={2} placeholder="Ringkasan 1–2 kalimat (muncul di kartu)" className="ha-input w-full"/>
      <div className="flex items-center justify-between gap-2 text-[12px] text-[var(--ha-faint)]">
        <span>Isi analisis · # judul bagian, - poin, **tebal**</span>
        <button type="button" onClick={() => setBody(b => b.trim() ? b : TEMPLATE)} disabled={Boolean(body.trim())} className="font-semibold text-[var(--ha-cyan)] disabled:opacity-40">Pakai template</button>
      </div>
      <textarea value={body} onChange={e => setBody(e.target.value)} rows={12} placeholder={"Isi analisis.\n\n# Judul bagian\n- poin penting\n**tebal** untuk level kunci"} className="ha-input w-full font-mono text-[13px]"/>
      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--ha-line-strong)] px-3 py-3 text-[12px] text-[var(--ha-muted)] hover:border-[var(--ha-cyan)]">
        <ImagePlus size={15}/>{image ? image.name : initial?.image_path ? "Ganti gambar chart (opsional)" : "Tambah gambar chart (opsional)"}
        <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => setImage(e.target.files?.[0] ?? null)}/>
      </label>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[13px] text-[var(--ha-muted)]"><input type="checkbox" checked={published} onChange={e => setPublished(e.target.checked)} className="accent-[var(--ha-cyan)]"/>Tayangkan ke pelanggan</label>
        <button type="button" onClick={() => void save()} disabled={busy || !title.trim() || !body.trim()} className="ha-btn-primary ml-auto">{busy && <Loader2 size={14} className="animate-spin"/>}Simpan</button>
      </div>
      {error && <p className="text-[12px] text-[var(--ha-bear)]">{error}</p>}
    </div>
  </div>;
}

function Detail({ o, onClose, admin, onEdit, onDelete }: { o: Outlook; onClose: () => void; admin: boolean; onEdit: () => void; onDelete: () => void }) {
  return <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={o.title} onClick={onClose}>
    <article className="w-full max-w-3xl overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)]" onClick={e => e.stopPropagation()}>
      <Cover path={o.image_path} className="max-h-[420px] w-full object-cover"/>
      <div className="p-6">
        <div className="flex flex-wrap items-center gap-2">
          <BiasBadge bias={o.bias} big/><span className="text-[12px] text-[var(--ha-faint)]">Outlook {o.horizon} · {when(o.published_at)}</span>
          <button type="button" onClick={onClose} className="ml-auto rounded-lg p-1.5 text-[var(--ha-muted)] hover:text-[var(--ha-ink)]" aria-label="Tutup"><X size={18}/></button>
        </div>
        <h2 className="mt-3 text-[26px] font-semibold leading-tight tracking-tight">{o.title}</h2>
        {o.summary && <p className="mt-2 text-[16px] leading-7 text-[var(--ha-ink)]">{o.summary}</p>}
        {o.symbols.length > 0 && <div className="mt-4 flex flex-wrap gap-2">{o.symbols.map(s => <Link key={s} href={`/terminal?symbol=${s}&tf=4h`}
          className="inline-flex items-center gap-1.5 rounded-full border border-[var(--ha-line-strong)] px-2.5 py-1 text-[12px] font-semibold hover:border-[var(--ha-cyan)]"><CoinIcon symbol={s} size={16}/>{s.replace(/USDT$/, "")}<ArrowRight size={11}/></Link>)}</div>}
        <div className="mt-5 border-t border-[var(--ha-line)] pt-5"><RichText text={o.body}/></div>
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-[var(--ha-line)] pt-4">
          <Link href="/analyst" className="ha-btn-primary"><MessageCircle size={15}/>Tanya analyst soal ini</Link>
          {admin && <><button type="button" onClick={onEdit} className="ha-btn-ghost"><Pencil size={14}/>Ubah</button>
            <button type="button" onClick={onDelete} className="ha-btn-ghost text-[var(--ha-bear)]"><Trash2 size={14}/>Hapus</button></>}
        </div>
        <p className="mt-4 text-[11px] text-[var(--ha-faint)]">Pandangan analyst untuk edukasi, bukan perintah beli atau jual.</p>
      </div>
    </article>
  </div>;
}

export default function OutlookBoard() {
  const account = useAccount();
  const admin = Boolean(account?.isAdmin);
  const [items, setItems] = useState<Outlook[] | null>(null);
  const [picked, setOpen] = useState<Outlook | null>(null);
  // The notification bell links here with ?id=, so that outlook opens straight away.
  const router = useRouter();
  const linkedId = useSearchParams().get("id");
  const open = picked ?? (linkedId ? items?.find(o => o.id === linkedId) ?? null : null);
  const closeDetail = () => { setOpen(null); if (linkedId) router.replace("/outlook", { scroll: false }); };
  const [editing, setEditing] = useState<Outlook | null | "new">(null);
  const load = useCallback(async () => {
    const { data } = await createClient().from("ha_outlooks").select("id,title,bias,horizon,symbols,summary,body,image_path,published,published_at,tier").order("published_at", { ascending: false }).limit(60);
    setItems((data ?? []) as Outlook[]);
  }, []);
  useEffect(() => { const t = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(t); }, [load]);
  async function remove(o: Outlook) {
    if (!window.confirm(`Hapus outlook "${o.title}"?`)) return;
    const db = createClient();
    await db.from("ha_outlooks").delete().eq("id", o.id);
    if (o.image_path) await db.storage.from("ha-content").remove([o.image_path]);
    closeDetail(); void load();
  }
  const [featured, ...rest] = items ?? [];

  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex flex-wrap items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div>
        <h1 className="text-[18px] font-semibold tracking-tight">Outlook</h1>
        <p className="text-[11px] text-[var(--ha-faint)]">Pandangan pasar dari analyst Hidden Alpha</p>
      </div>
      {admin && <button type="button" onClick={() => setEditing("new")} className="ha-btn-primary ml-auto"><Plus size={15}/>Tulis outlook</button>}
    </header>
    <div className="mx-auto max-w-[1200px] space-y-6 px-4 py-6 lg:px-6">
      <MarketNow/>
      {items === null ? <div className="ha-skeleton h-64 w-full rounded-2xl"/>
        : !items.length ? <div className="ha-panel px-6 py-14 text-center">
            <Telescope size={30} className="mx-auto text-[var(--ha-cyan)]"/>
            <p className="mt-3 text-[16px] font-semibold">Outlook pertama segera terbit</p>
            <p className="mx-auto mt-1 max-w-md text-[13px] text-[var(--ha-muted)]">Analyst akan membagikan pandangan harian dan mingguan di sini, lengkap dengan level penting dan koin yang perlu dipantau.</p>
          </div>
        : <>
          <button type="button" onClick={() => setOpen(featured)} className="group grid w-full overflow-hidden rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-surface)] text-left transition hover:border-[rgba(34,200,245,.45)] md:grid-cols-[1.2fr_1fr]">
            <div className="flex flex-col p-6">
              <div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-[var(--ha-cyan)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#03121c]">Terbaru</span>
                <BiasBadge bias={featured.bias}/>{!featured.published && <span className="text-[11px] text-[var(--ha-warn)]">Draft</span>}</div>
              <h2 className="mt-3 text-[24px] font-semibold leading-tight tracking-tight group-hover:text-[var(--ha-cyan)]">{featured.title}</h2>
              {featured.summary && <p className="mt-2 text-[15px] leading-7 text-[var(--ha-muted)]">{featured.summary}</p>}
              <div className="mt-auto flex flex-wrap items-center gap-2 pt-5 text-[12px] text-[var(--ha-faint)]">
                <CalendarDays size={13}/>{when(featured.published_at)} · {featured.horizon}
                {featured.symbols.slice(0, 5).map(s => <span key={s} className="inline-flex items-center gap-1 rounded-full border border-[var(--ha-line)] px-2 py-0.5 text-[11px] text-[var(--ha-muted)]"><CoinIcon symbol={s} size={13}/>{s.replace(/USDT$/, "")}</span>)}
              </div>
            </div>
            {featured.image_path ? <Cover path={featured.image_path} className="h-full min-h-[220px] w-full object-cover"/>
              : <div className="hidden min-h-[220px] bg-[radial-gradient(100%_100%_at_100%_0%,rgba(34,200,245,.25),transparent_60%),radial-gradient(80%_80%_at_0%_100%,rgba(31,196,127,.18),transparent_60%),var(--ha-panel-2)] md:block"/>}
          </button>
          {rest.length > 0 && <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {rest.map(o => <button key={o.id} type="button" onClick={() => setOpen(o)} className="group flex flex-col overflow-hidden rounded-2xl border border-[var(--ha-line)] bg-[var(--ha-surface)] text-left transition hover:-translate-y-0.5 hover:border-[var(--ha-line-strong)]">
              <Cover path={o.image_path} className="h-36 w-full object-cover"/>
              <div className="flex flex-1 flex-col p-4">
                <div className="flex items-center gap-2"><BiasBadge bias={o.bias}/><span className="text-[11px] text-[var(--ha-faint)]">{short(o.published_at)} · {o.horizon}</span></div>
                <h3 className="mt-2 text-[16px] font-semibold leading-snug group-hover:text-[var(--ha-cyan)]">{o.title}</h3>
                {o.summary && <p className="mt-1 line-clamp-3 text-[13px] leading-5 text-[var(--ha-muted)]">{o.summary}</p>}
              </div>
            </button>)}
          </div>}
        </>}
    </div>
    {open && <Detail o={open} admin={admin} onClose={closeDetail} onEdit={() => { setEditing(open); closeDetail(); }} onDelete={() => void remove(open)}/>}
    {editing && <Editor initial={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void load(); }}/>}
  </main>;
}
