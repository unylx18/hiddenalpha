"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, CalendarClock, ImagePlus, Loader2, Newspaper, Pencil, Plus, Search, Trash2, X } from "lucide-react";
import { useAccount } from "@/components/account/account-context";
import { useI18n } from "@/components/i18n/provider";
import { createClient } from "@/lib/supabase/client";
import RichText from "./rich-text";

const CATEGORIES = ["daily", "macro", "market", "breaking"] as const;
const IMPACTS = ["low", "medium", "high"] as const;
type Category = typeof CATEGORIES[number];
type Impact = typeof IMPACTS[number];
type News = {id: string; title: string; category: Category; impact: Impact; symbols: string[]; summary: string; body: string; source_name: string | null; source_url: string | null; image_path: string | null; published: boolean; published_at: string | null; created_at: string; updated_at: string};
const BUCKET = "ha-news";
const FIELDS = "id,title,category,impact,symbols,summary,body,source_name,source_url,image_path,published,published_at,created_at,updated_at";
const categoryLabels: Record<Category, string> = {daily: "Daily Brief", macro: "Macro Update", market: "Market Update", breaking: "Breaking News"};
const impactTone: Record<Impact, string> = {low: "text-[var(--ha-muted)]", medium: "text-[var(--ha-warn)]", high: "text-[var(--ha-bear)]"};
const dateText = (n: News, locale: string) => new Intl.DateTimeFormat(locale === "id" ? "id-ID" : "en-GB", {dateStyle:"medium", timeStyle:"short"}).format(new Date(n.published_at ?? n.created_at));

function safeUrl(value: string) {
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : null; } catch { return null; }
}

function Cover({path, className}: {path: string; className: string}) {
  const [cover, setCover] = useState<{path: string; url: string} | null>(null);
  useEffect(() => {
    let alive = true;
    void createClient().storage.from(BUCKET).createSignedUrl(path, 900).then(({data}) => {
      if (alive && data?.signedUrl) setCover({path, url: data.signedUrl});
    }).catch(() => undefined);
    return () => {alive = false;};
  }, [path]);
  // eslint-disable-next-line @next/next/no-img-element
  return cover?.path === path ? <img src={cover.url} alt="" loading="lazy" className={className}/> : null;
}

function Tags({n}: {n: News}) {
  const {locale} = useI18n();
  return <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
    <span className="rounded-full border border-[var(--ha-line-strong)] bg-[var(--ha-raised)] px-2.5 py-1 text-[var(--ha-cyan)]">{categoryLabels[n.category]}</span>
    <span className={impactTone[n.impact]}>{n.impact.toUpperCase()} IMPACT</span>
    {!n.published && <span className="rounded-full border border-[var(--ha-line)] px-2 py-1 text-[var(--ha-warn)]">{locale === "id" ? "Draf" : "Draft"}</span>}
    {n.symbols.map(s => <span key={s} className="rounded-md bg-[var(--ha-raised)] px-2 py-1 text-[var(--ha-muted)]">{s}</span>)}
  </div>;
}

function Editor({initial, close, saved}: {initial: News | null; close: () => void; saved: () => void}) {
  const {locale} = useI18n();
  const id = locale === "id";
  const [title, setTitle] = useState(initial?.title ?? "");
  const [category, setCategory] = useState<Category>(initial?.category ?? "daily");
  const [impact, setImpact] = useState<Impact>(initial?.impact ?? "medium");
  const [symbols, setSymbols] = useState(initial?.symbols.join(", ") ?? "");
  const [summary, setSummary] = useState(initial?.summary ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [sourceName, setSourceName] = useState(initial?.source_name ?? "");
  const [sourceUrl, setSourceUrl] = useState(initial?.source_url ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [removeCover, setRemoveCover] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {dialog.current?.showModal();}, []);
  async function save(publish: boolean) {
    if (busy) return;
    if (!publish && initial?.published && !window.confirm(id?"Batalkan tayang berita ini?":"Unpublish this article?")) return;
    setError("");
    if (!title.trim() || !summary.trim() || !body.trim()) {
      setError(id ? "Judul, ringkasan, dan isi wajib diisi." : "Title, summary and article are required."); return;
    }
    const url = sourceUrl.trim() ? safeUrl(sourceUrl.trim()) : null;
    if (sourceUrl.trim() && !url) {setError(id ? "Gunakan URL sumber HTTPS yang valid." : "Enter a valid HTTPS source URL."); return;}
    setBusy(true);
    const db = createClient();
    let uploaded: string | null = null;
    let committed = false;
    try {
      if (file) {
        const ext = ({"image/png":"png","image/jpeg":"jpg","image/webp":"webp"} as Record<string,string>)[file.type];
        if (!ext || file.size > 5*1024*1024) throw new Error(id ? "Gambar harus PNG, JPG atau WebP, maksimum 5 MB." : "Choose PNG, JPG or WebP, maximum 5 MB.");
        const path = crypto.randomUUID() + "." + ext;
        const {error: uploadError} = await db.storage.from(BUCKET).upload(path, file, {contentType: file.type, upsert: false});
        if (uploadError) throw uploadError;
        uploaded = path;
      }
      const now = new Date().toISOString();
      const image_path = uploaded ?? (removeCover ? null : initial?.image_path ?? null);
      const row = {title: title.trim(), category, impact, symbols: [...new Set(symbols.toUpperCase().split(/[\s,]+/).map(s=>s.replace(/[^A-Z0-9]/g,"").slice(0,16)).filter(Boolean))].slice(0,12),
        summary: summary.trim(), body: body.trim(), source_name: sourceName.trim() || null, source_url: url, image_path, published: publish,
        published_at: publish ? initial?.published_at && initial.published ? initial.published_at : now : null, updated_at: now};
      const result = initial ? await db.from("ha_news").update(row).eq("id", initial.id).select("id").single() : await db.from("ha_news").insert(row).select("id").single();
      if (result.error) throw result.error;
      committed = true;
      if (initial?.image_path && initial.image_path !== image_path) await db.storage.from(BUCKET).remove([initial.image_path]).catch(()=>undefined);
      saved();
    } catch (e) {
      if (uploaded && !committed) await db.storage.from(BUCKET).remove([uploaded]).catch(()=>undefined);
      setError(e && typeof e === "object" && "message" in e ? String(e.message) : id ? "Gagal menyimpan berita." : "Could not save the article.");
    } finally {setBusy(false);}
  }
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();if (!busy) close();}} aria-label={id?"Tulis berita":"Write news"}
    className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_24px)] max-w-2xl overflow-y-auto rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-4 text-[var(--ha-ink)] backdrop:bg-black/70 sm:p-6">
    <div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-lg font-semibold">{initial ? id?"Edit berita":"Edit article" : id?"Tulis berita":"Write news"}</h2><button type="button" disabled={busy} onClick={close} aria-label={id?"Tutup":"Close"} className="ha-btn-ghost"><X size={18}/></button></div>
    <form className="space-y-3" onSubmit={e=>e.preventDefault()}>
      <label className="block text-xs font-medium">{id?"Judul":"Title"}<input required maxLength={180} value={title} onChange={e=>setTitle(e.target.value)} placeholder="Post-FOMC: BTC market reaction" className="ha-input mt-1 w-full"/></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-xs font-medium">{id?"Kategori":"Category"}<select value={category} onChange={e=>setCategory(e.target.value as Category)} className="ha-input mt-1 w-full">{CATEGORIES.map(c=><option key={c} value={c}>{categoryLabels[c]}</option>)}</select></label>
        <label className="block text-xs font-medium">Impact<select value={impact} onChange={e=>setImpact(e.target.value as Impact)} className="ha-input mt-1 w-full">{IMPACTS.map(i=><option key={i} value={i}>{i.toUpperCase()}</option>)}</select></label>
      </div>
      <label className="block text-xs font-medium">{id?"Aset terkait (opsional)":"Related assets (optional)"}<input maxLength={200} value={symbols} onChange={e=>setSymbols(e.target.value)} placeholder="BTC, ETH, XAUUSD, DXY" className="ha-input mt-1 w-full"/></label>
      <label className="block text-xs font-medium">{id?"Ringkasan":"Summary"}<textarea required maxLength={500} rows={2} value={summary} onChange={e=>setSummary(e.target.value)} className="ha-input mt-1 w-full"/></label>
      <label className="block text-xs font-medium">{id?"Isi berita · # judul, - poin, **tebal**":"Article · # heading, - bullets, **bold**"}<textarea required maxLength={20000} rows={9} value={body} onChange={e=>setBody(e.target.value)} className="ha-input mt-1 w-full font-mono"/></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-xs font-medium">{id?"Nama sumber":"Source name"}<input maxLength={120} value={sourceName} onChange={e=>setSourceName(e.target.value)} placeholder="Federal Reserve" className="ha-input mt-1 w-full"/></label>
        <label className="block text-xs font-medium">{id?"Tautan sumber (HTTPS)":"Source link (HTTPS)"}<input maxLength={2048} type="url" value={sourceUrl} onChange={e=>setSourceUrl(e.target.value)} placeholder="https://..." className="ha-input mt-1 w-full"/></label>
      </div>
      <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-dashed border-[var(--ha-line-strong)] px-3 py-3 text-xs text-[var(--ha-muted)]"><ImagePlus size={16}/>{file?.name ?? (initial?.image_path&&!removeCover?(id?"Ganti gambar":"Replace image"):(id?"Tambah gambar (opsional, maks. 5 MB)":"Add image (optional, max 5 MB)"))}<input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={e=>{setFile(e.target.files?.[0]??null);setRemoveCover(false);}}/></label>
      {(file || (initial?.image_path&&!removeCover)) && <button type="button" className="text-xs text-[var(--ha-bear)]" onClick={()=>{setFile(null);setRemoveCover(true);}}>{id?"Hapus gambar":"Remove image"}</button>}
      {error && <p role="alert" className="text-sm text-[var(--ha-bear)]">{error}</p>}
      <div className="flex flex-wrap justify-end gap-2 border-t border-[var(--ha-line)] pt-3">
        <button type="button" disabled={busy} onClick={()=>void save(false)} className="ha-btn-ghost">{initial?.published ? id?"Batalkan tayang":"Unpublish" : id?"Simpan draf":"Save draft"}</button>
        <button type="button" disabled={busy} onClick={()=>void save(true)} className="ha-btn-primary">{busy&&<Loader2 size={15} className="animate-spin"/>}{initial?.published ? id?"Simpan perubahan":"Save changes" : id?"Tayangkan berita":"Publish news"}</button>
      </div>
    </form>
  </dialog>;
}

function Detail({n, admin, close, edit, remove}: {n: News; admin: boolean; close:()=>void; edit:()=>void; remove:()=>void}) {
  const {locale} = useI18n();
  const id = locale === "id";
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {dialog.current?.showModal();}, []);
  const url = n.source_url ? safeUrl(n.source_url) : null;
  return <dialog ref={dialog} onCancel={e=>{e.preventDefault();close();}} aria-label={n.title}
    className="fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%_-_24px)] max-w-3xl overflow-y-auto rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] text-[var(--ha-ink)] backdrop:bg-black/70">
    <div className="flex items-center justify-between gap-2 border-b border-[var(--ha-line)] p-3"><span className="text-xs font-semibold uppercase tracking-wider text-[var(--ha-cyan)]">Hidden Alpha News</span><button className="ha-btn-ghost" onClick={close} aria-label={id?"Tutup":"Close"}><X size={18}/></button></div>
    {n.image_path && <Cover path={n.image_path} className="max-h-[420px] w-full object-contain"/>}
    <article className="space-y-4 break-words p-4 sm:p-6">
      <Tags n={n}/><div className="text-xs text-[var(--ha-faint)]">{dateText(n,locale)}</div>
      <h2 className="text-2xl font-bold leading-tight sm:text-3xl">{n.title}</h2><p className="text-[15px] leading-7">{n.summary}</p>
      <div className="border-t border-[var(--ha-line)] pt-4"><RichText text={n.body}/></div>
      {(n.source_name||url)&&<p className="text-sm text-[var(--ha-muted)]">{id?"Sumber: ":"Source: "}{url?<a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--ha-cyan)]">{n.source_name||new URL(url).hostname}<ArrowUpRight size={14}/></a>:n.source_name}</p>}
      {admin&&<div className="flex gap-2 border-t border-[var(--ha-line)] pt-3"><button className="ha-btn-ghost" onClick={edit}><Pencil size={14}/>{id?"Edit":"Edit"}</button><button className="ha-btn-ghost text-[var(--ha-bear)]" onClick={remove}><Trash2 size={14}/>{id?"Hapus":"Delete"}</button></div>}
      <p className="text-xs text-[var(--ha-faint)]">{id?"Informasi pasar untuk edukasi; bukan rekomendasi beli atau jual.":"Market information for education; not a buy or sell recommendation."}</p>
    </article>
  </dialog>;
}

export default function NewsBoard() {
  const account = useAccount();
  const admin = Boolean(account?.isAdmin);
  const {locale} = useI18n();
  const id = locale === "id";
  const [items,setItems]=useState<News[]|null>(null);
  const [error,setError]=useState("");
  const [category,setCategory]=useState<Category|"all">("all");
  const [query,setQuery]=useState("");
  const [limit,setLimit]=useState(50);
  const [editing,setEditing]=useState<News|"new"|null>(null);
  const [picked,setOpen]=useState<News|null>(null);
  // The notification bell links here with ?id=, so that article opens straight away.
  const router=useRouter();
  const linkedId=useSearchParams().get("id");
  const open=picked??(linkedId?items?.find(n=>n.id===linkedId)??null:null);
  const closeDetail=()=>{setOpen(null);if(linkedId)router.replace("/news",{scroll:false});};
  const load=useCallback(async()=>{
    const result=await createClient().from("ha_news").select(FIELDS).order("published_at",{ascending:false,nullsFirst:admin}).order("created_at",{ascending:false}).limit(limit);
    if(result.error){setError(result.error.message);return;}
    setError("");setItems((result.data??[]) as News[]);
  },[admin,limit]);
  useEffect(()=>{const timer=window.setTimeout(()=>void load(),0);return ()=>window.clearTimeout(timer);},[load]);
  const filtered=useMemo(()=>{const q=query.trim().toLowerCase();return (items??[]).filter(n=>(category==="all"||n.category===category)&&(!q||[n.title,n.summary,n.source_name??"",...n.symbols].join(" ").toLowerCase().includes(q)));},[items,category,query]);
  async function remove(n:News){
    if(!window.confirm(id?"Hapus berita ini secara permanen?":"Permanently delete this article?"))return;
    const db=createClient();
    const result=await db.from("ha_news").delete().eq("id",n.id).select("id").single();
    if(result.error){setError(result.error.message);closeDetail();return;}
    if(n.image_path)await db.storage.from(BUCKET).remove([n.image_path]);
    closeDetail();void load();
  }
  return <main className="min-w-0">
    <header className="sticky top-14 z-30 flex flex-wrap items-center gap-3 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] px-4 py-3 backdrop-blur-xl lg:top-0 lg:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3"><Newspaper size={21} className="shrink-0 text-[var(--ha-cyan)]"/><div><h1 className="text-lg font-semibold tracking-tight">News</h1><p className="text-xs text-[var(--ha-faint)]">{id?"Berita dan perkembangan pasar terkini":"Market news and latest developments"}</p></div></div>
      {admin&&<button type="button" onClick={()=>setEditing("new")} className="ha-btn-primary"><Plus size={15}/>{id?"Tulis berita":"Write news"}</button>}
    </header>
    <div className="mx-auto max-w-5xl space-y-4 p-4 lg:p-6">
      <section className="rounded-2xl border border-[var(--ha-line-strong)] bg-[radial-gradient(100%_120%_at_0%_0%,rgba(34,200,245,.13),transparent_70%),var(--ha-surface)] p-5">
        <p className="text-xs font-semibold uppercase tracking-[.15em] text-[var(--ha-cyan)]">Hidden Alpha Research</p>
        <h2 className="mt-2 text-xl font-semibold">{id?"Apa yang terjadi di market?":"What's happening in the market?"}</h2>
        <p className="mt-1 text-sm text-[var(--ha-muted)]">{id?"Daily brief, data makro, reaksi pasar dan breaking news. Outlook tetap menjadi tempat analisis ke depan.":"Daily briefs, macro releases, market reactions and breaking news. Forward-looking analysis stays in Outlook."}</p>
      </section>
      <div className="flex flex-wrap gap-2" aria-label={id?"Filter kategori":"Category filter"}>
        {(["all",...CATEGORIES] as const).map(c=><button key={c} type="button" aria-pressed={category===c} onClick={()=>setCategory(c)} className={"rounded-full border px-3 py-2 text-xs font-semibold "+(category===c?"border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]":"border-[var(--ha-line)] text-[var(--ha-muted)] hover:text-[var(--ha-ink)]")}>{c==="all"?id?"Semua":"All":categoryLabels[c]}</button>)}
      </div>
      <label className="flex items-center gap-2 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-surface)] px-3 py-2"><Search size={16} className="text-[var(--ha-faint)]"/><input aria-label={id?"Cari berita":"Search news"} value={query} onChange={e=>setQuery(e.target.value)} placeholder={id?"Cari judul, aset, sumber...":"Search headline, asset, source..."} className="min-w-0 flex-1 bg-transparent text-sm outline-none"/></label>
      {error?<div role="alert" className="rounded-xl border border-[var(--ha-line)] p-4 text-sm text-[var(--ha-bear)]">{id?"Berita gagal dimuat.":"Unable to load news."} <button onClick={()=>void load()} className="ml-2 underline">{id?"Coba lagi":"Retry"}</button>{admin&&<p className="mt-2 break-words text-xs">{error}</p>}</div>:items===null?<div className="ha-skeleton h-40 w-full rounded-2xl"/>:filtered.length===0?<div className="rounded-2xl border border-dashed border-[var(--ha-line-strong)] p-10 text-center"><Newspaper size={32} className="mx-auto text-[var(--ha-faint)]"/><p className="mt-3 font-semibold">{items.length?(id?"Tidak ada hasil":"No matches"):(id?"Belum ada berita":"No news yet")}</p><p className="mt-1 text-sm text-[var(--ha-muted)]">{items.length?(id?"Ubah pencarian atau filter.":"Try another search or category."):(id?"Market update terbaru akan muncul di sini.":"Latest market updates will appear here.")}</p></div>:<div className="space-y-3">
        {filtered.map(n=><button type="button" key={n.id} onClick={()=>setOpen(n)} className="group flex w-full flex-col overflow-hidden rounded-2xl border border-[var(--ha-line)] bg-[var(--ha-surface)] text-left transition hover:border-[var(--ha-cyan)] sm:flex-row">
          {n.image_path&&<Cover path={n.image_path} className="aspect-video w-full object-cover sm:w-48"/>}
          <div className="min-w-0 flex-1 space-y-2 p-4"><Tags n={n}/><h2 className="break-words text-base font-semibold leading-snug group-hover:text-[var(--ha-cyan)] sm:text-lg">{n.title}</h2><p className="line-clamp-2 break-words text-sm leading-6 text-[var(--ha-muted)]">{n.summary}</p><div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--ha-faint)]"><CalendarClock size={13}/>{dateText(n,locale)}{n.source_name&&<span>· {n.source_name}</span>}<ArrowUpRight size={14} className="ml-auto"/></div></div>
        </button>)}
      </div>}
      {items&&items.length===limit&&<button onClick={()=>setLimit(n=>n+50)} className="ha-btn-ghost w-full">{id?"Muat lebih banyak":"Load more"}</button>}
    </div>
    {open&&<Detail n={open} admin={admin} close={closeDetail} edit={()=>{setEditing(open);closeDetail();}} remove={()=>void remove(open)}/>}
    {editing&&admin&&<Editor initial={editing==="new"?null:editing} close={()=>setEditing(null)} saved={()=>{setEditing(null);void load();}}/>}
  </main>;
}
