// Web push for Hidden Alpha. Called by database triggers / pg_cron with x-cron-secret.
//   {type: "signals", ids: [...]}   new live signals: full details for members of that tier,
//                                   a locked teaser (throttled) for everyone else
//   {type: "payment", id}           a customer submitted a payment proof -> admins
//   {type: "payment_result", id}    approved / rejected -> the customer
//   {type: "reminders"}             hourly: trial ending, plan H-3 / H-1, expired (push + Telegram)
//   {type: "econ"}                  every 5 min: high-impact economic release in ~30 minutes -> everyone opted in
//   {type: "gold", ids: [...]}      new Gold Lab signals -> members with access who opted in to Gold Lab push
import webpush from "npm:web-push@3.6.7";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const APP_URL = "https://hiddenalpha.vercel.app";

type Target = { user_id: string; endpoint: string; p256dh: string; auth: string; mode?: "full" | "teaser" };
type Signal = { id: string; symbol: string; side: "LONG" | "SHORT"; entry: number; stop: number; take_profit: number | null; engine: string; tier: "vip" | "vvip"; status: string };

async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers: { ...headers, ...(init.headers as Record<string, string> ?? {}) } });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) =>
  (await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) })).json() as Promise<T>;

let configured = false;
async function configure() {
  if (configured) return true;
  const [c] = await rpc<{ public_key: string | null; private_key: string | null; subject: string | null }[]>("ha_push_config");
  if (!c?.public_key || !c.private_key) return false;
  webpush.setVapidDetails(c.subject || APP_URL, c.public_key, c.private_key);
  configured = true;
  return true;
}

type Payload = { title: string; body: string; url: string; tag: string };
async function deliver(targets: Target[], payload: (t: Target) => Payload) {
  let sent = 0;
  await Promise.all(targets.map(async t => {
    try {
      await webpush.sendNotification({ endpoint: t.endpoint, keys: { p256dh: t.p256dh, auth: t.auth } }, JSON.stringify(payload(t)), { TTL: 3600, urgency: "high" });
      sent++;
      await rpc("ha_push_result", { p_endpoint: t.endpoint, p_ok: true, p_gone: false }).catch(() => null);
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode ?? 0;
      await rpc("ha_push_result", { p_endpoint: t.endpoint, p_ok: false, p_gone: code === 404 || code === 410 }).catch(() => null);
    }
  }));
  return sent;
}

// One product per market (11 Dec 2026): members see the market, not the strategy behind a signal.
const ENGINE: Record<string, string> = { "intraday-15m": "Crypto", "swing-4h": "Crypto", "trend-d1": "Crypto", "gold-scalp-5m": "Gold XAU", "gold-scalp-15m": "Gold XAU", "gold-grid": "Gold XAU", "gold-ny-5m": "Gold XAU", "gold-swing-4h": "Gold XAU", "gold-trend-d1": "Gold XAU" };
const fmt = (v: number) => v >= 1000 ? v.toFixed(2) : v >= 10 ? v.toFixed(3) : v >= 1 ? v.toFixed(4) : v.toFixed(6);
const base = (s: string) => s.replace(/USDT$/, "");

async function signals(ids: string[]) {
  const clean = ids.filter(x => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 50);
  if (!clean.length) return { sent: 0 };
  const rows = await (await rest(`ha_signals?select=id,symbol,side,entry,stop,take_profit,engine,tier,status&id=in.(${clean.join(",")})`)).json() as Signal[];
  let sent = 0;
  // One push per user per batch: full details for the first readable signal, or one teaser.
  const done = new Set<string>();
  const teased: string[] = [];
  for (const s of rows.sort((a, b) => (a.tier === "vvip" ? -1 : 1) - (b.tier === "vvip" ? -1 : 1))) {
    const targets = (await rpc<Target[]>("ha_push_signal_targets", { p_signal: s.id })).filter(t => !done.has(t.endpoint));
    const others = rows.length > 1 ? ` (+${rows.length - 1} sinyal lain)` : "";
    sent += await deliver(targets, t => {
      done.add(t.endpoint);
      if (t.mode === "teaser") {
        teased.push(t.user_id);
        return { title: s.tier === "vvip" ? "🔒 SINYAL VVIP baru" : "🔒 SINYAL VIP baru", body: `${ENGINE[s.engine] ?? s.engine} baru terbit. Upgrade untuk membuka entry, stop dan target.`, url: `/billing?tier=${s.tier}`, tag: `teaser-${s.tier}` };
      }
      const target = s.take_profit !== null ? `TP ${fmt(Number(s.take_profit))}` : "exit trailing";
      return {
        title: `${s.side === "LONG" ? "🟢" : "🔴"} ${s.side} ${base(s.symbol)} · ${ENGINE[s.engine] ?? s.engine}${s.tier === "vvip" ? " · VVIP" : ""}`,
        body: `Entry ${fmt(Number(s.entry))} · SL ${fmt(Number(s.stop))} · ${target}${others}`,
        url: rows.length > 1 ? "/signals" : `/signals/${s.id}`, tag: `signal-${s.id}`,
      };
    });
  }
  if (teased.length) await rpc("ha_push_record", { p_user_ids: [...new Set(teased)], p_kind: "teaser", p_ref: new Date().toISOString() }).catch(() => null);
  return { sent };
}

type PayInfo = { invoice_no: string; user_id: string | null; email: string | null; plan: string; method: string; amount_idr: number; amount_usdt: number | null; status: string; reject_reason: string | null };
const PLAN: Record<string, string> = { monthly: "VIP Bulanan", yearly: "VIP Tahunan", vvip_monthly: "VVIP Bulanan", vvip_yearly: "VVIP Tahunan" };
const amountText = (p: PayInfo) => p.method === "usdt" && p.amount_usdt !== null ? `${Number(p.amount_usdt).toFixed(2)} USDT` : `Rp${p.amount_idr.toLocaleString("id-ID")}`;

async function payment(id: string, result: boolean) {
  const [p] = await rpc<PayInfo[]>("ha_push_payment_info", { p_order: id });
  if (!p) return { sent: 0 };
  if (!result) {
    const admins = await rpc<Target[]>("ha_push_admin_targets");
    return { sent: await deliver(admins, () => ({ title: `💰 Pembayaran baru ${p.invoice_no}`, body: `${PLAN[p.plan] ?? p.plan} · ${amountText(p)} · ${p.email ?? ""}`, url: "/admin", tag: `pay-${id}` })) };
  }
  if (!p.user_id) return { sent: 0 };
  const subs = await (await rest(`push_subscriptions?select=user_id,endpoint,p256dh,auth&user_id=eq.${p.user_id}&failures=lt.10`)).json() as Target[];
  const ok = p.status === "approved";
  return { sent: await deliver(subs, () => ok
    ? { title: "✅ Pembayaran terverifikasi", body: `${PLAN[p.plan] ?? p.plan} aktif. Selamat trading!`, url: `/billing/invoice/${id}`, tag: `pay-${id}` }
    : { title: "Pembayaran belum terverifikasi", body: p.reject_reason ?? "Cek halaman pembayaran.", url: `/billing/pay/${id}`, tag: `pay-${id}` }) };
}

const REMIND: Record<string, { title: string; body: string }> = {
  trial_welcome: { title: "Trial VIP 72 jam aktif", body: "Kamu punya 3 hari untuk melihat sinyal swing 4 jam. Buka sinyal live dan aktifkan notifikasi." },
  trial_mid: { title: "Trial sudah separuh jalan", body: "Kamu sudah melihat ritme sinyalnya. VIP bulanan Rp149.000 menjaga akses tidak putus." },
  trial_1h: { title: "⏳ Trial VIP tinggal 1 jam", body: "Pilih VIP bulanan Rp149.000 supaya sinyal dan terminal tetap terbuka." },
  h3: { title: "Paketmu berakhir 3 hari lagi", body: "Perpanjang sekarang; sisa masa aktif tetap terhitung." },
  h1: { title: "Paketmu berakhir besok", body: "Perpanjang supaya sinyal tidak terkunci." },
  expired: { title: "Trial atau paket sudah berakhir", body: "Radar dan hasil sinyal masih terbuka. VIP bulanan mengembalikan sinyal live." },
  vvip_h3: { title: "VVIP berakhir 3 hari lagi", body: "Perpanjang VVIP untuk tetap dapat sinyal VVIP dan Private Analyst." },
};
async function reminders() {
  const due = await rpc<(Target & { kind: string; ends_at: string; chat_id: number | null })[]>("ha_push_reminders");
  let sent = 0;
  const pushes = due.filter(d => d.endpoint);
  sent += await deliver(pushes.filter(d => REMIND[(d as unknown as { kind: string }).kind]), d => {
    const kind = (d as unknown as { kind: string }).kind;
    const dest = kind === "trial_welcome" ? "/signals" : "/billing";
    return { ...REMIND[kind], url: dest, tag: `remind-${kind}` };
  });
  if (BOT_TOKEN) {
    const chats = new Map<number, string>();
    for (const d of due) if (d.chat_id) chats.set(d.chat_id, d.kind);
    for (const [chat, kind] of chats) {
      const r = REMIND[kind];
      if (!r) continue;
      const dest = kind === "trial_welcome" ? "/signals" : "/billing";
      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chat, text: `<b>${r.title}</b>\n${r.body}\n${APP_URL}${dest}`, parse_mode: "HTML", disable_web_page_preview: true }) }).catch(() => null);
    }
  }
  const byKind = new Map<string, { users: Set<string>; ref: string }[]>();
  for (const d of due) {
    const list = byKind.get(d.kind) ?? [];
    let g = list.find(x => x.ref === d.ends_at);
    if (!g) { g = { users: new Set(), ref: d.ends_at }; list.push(g); }
    g.users.add(d.user_id);
    byKind.set(d.kind, list);
  }
  for (const [kind, groups] of byKind) for (const g of groups)
    await rpc("ha_push_record", { p_user_ids: [...g.users], p_kind: "remind_" + kind, p_ref: g.ref }).catch(() => null);
  return { sent, due: due.length };
}

type EconDue = { id: string; starts_at: string; currency: string; title: string; forecast: string | null; previous: string | null };
async function econ() {
  const due = await rpc<EconDue[]>("ha_push_econ_due");
  if (!due.length) return { sent: 0, due: 0 };
  const targets = await rpc<Target[]>("ha_push_econ_targets");
  const wib = (t: string) => new Date(t).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });
  const e = due[0], more = due.length > 1 ? ` (+${due.length - 1} rilis lain)` : "";
  const nums = [e.forecast && `Perkiraan ${e.forecast}`, e.previous && `Sebelumnya ${e.previous}`].filter(Boolean).join(" · ");
  return { due: due.length, sent: await deliver(targets, () => ({
    title: `⚠️ Berita besar ${e.currency} jam ${wib(e.starts_at)} WIB`,
    body: `${e.title}${more}. ${nums ? nums + ". " : ""}Volatilitas bisa melonjak; cek stop dan ukuran posisi.`,
    url: "/calendar", tag: `econ-${e.id}` })) };
}

const GOLD: Record<string, string> = { grid15: "Gold XAU", ny5: "Gold XAU", sc15: "Gold XAU", sc5: "Gold XAU", h4: "Gold XAU", d1: "Gold XAU" };
type GoldRow = { id: string; engine: string; side: "LONG" | "SHORT"; entry: number; stop: number; target: number | null; levels: number[] | null };
async function gold(ids: string[]) {
  const clean = ids.filter(x => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 10);
  if (!clean.length) return { sent: 0 };
  const rows = await (await rest(`ha_gold_lab_signals?select=id,engine,side,entry,stop,target,levels&id=in.(${clean.join(",")})`)).json() as GoldRow[];
  if (!rows.length) return { sent: 0 };
  const targets = await rpc<Target[]>("ha_gold_lab_targets");
  const s = rows[0], more = rows.length > 1 ? ` (+${rows.length - 1} lain)` : "", p = (v: number) => Number(v).toFixed(2);
  const body = s.engine === "grid15" && s.levels
    ? `Tahap ${s.levels.map(p).join(" / ")} (lot 1-1-2) · Hard stop ${p(s.stop)} · TP rata-rata +0,25 langkah${more}. Risiko tinggi.`
    : `Entry ${p(s.entry)} · SL ${p(s.stop)} · ${s.target !== null ? `TP ${p(s.target)}` : "exit trailing"}${more}. Eksperimental.`;
  return { sent: await deliver(targets, () => ({ title: `${s.side === "LONG" ? "🟢" : "🔴"} ${s.side} XAU · ${GOLD[s.engine] ?? s.engine}`, body, url: "/gold", tag: `gold-${s.id}` })) };
}

Deno.serve(async req => {
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32) return Response.json({ ok: false }, { status: 401 });
  const ok = await rpc<boolean>("ha_verify_cron_secret", { p_secret: secret }).catch(() => false);
  if (ok !== true) return Response.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => ({})) as { type?: string; ids?: string[]; id?: string };
  try {
    if (!(await configure())) return Response.json({ ok: false, error: "VAPID keys missing" }, { status: 503 });
    const r = body.type === "signals" ? await signals(Array.isArray(body.ids) ? body.ids : [])
      : body.type === "payment" ? await payment(String(body.id ?? ""), false)
      : body.type === "payment_result" ? await payment(String(body.id ?? ""), true)
      : body.type === "reminders" ? await reminders()
      : body.type === "econ" ? await econ()
      : body.type === "gold" ? await gold(Array.isArray(body.ids) ? body.ids : [])
      : { sent: 0 };
    return Response.json({ ok: true, type: body.type, ...r });
  } catch (e) {
    return Response.json({ ok: false, error: String(e).slice(0, 300) }, { status: 500 });
  }
});
