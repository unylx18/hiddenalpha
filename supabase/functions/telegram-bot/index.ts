// Supabase Edge Function `telegram-bot` (deploy with verify_jwt = false).
//
// Callers, each authenticated separately:
//  1. Telegram (webhook): header x-telegram-bot-api-secret-token = TELEGRAM_WEBHOOK_SECRET.
//     /start <code> links an account, /stop unlinks, and the message buttons.
//  2. Database triggers: header x-cron-secret, checked by ha_verify_cron_secret.
//     {type: "new-batch", ids} {type: "opened"|"tp1"|"breakeven"|"closed"|"expired", id} {type: "chat", id}
//  3. Owner, same x-cron-secret: {action: "setup"} registers the webhook,
//     {action: "demo"} sends one example of every message to the admin's own chat only
//     ({action: "demo", to: "channels"} to the two channels), {action: "sweep"} invites and removes channel members.
//
// Private channels: the owner adds the bot as admin to a channel named "... VIP" or "... VVIP"; it registers itself.
// People ask to join, and the bot lets in only linked accounts with that plan. Signals go to the channels once
// telegram_mode is 'channel' (ha_private.settings); before that they go to each member's chat.
//
// Secrets: TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET, optional TELEGRAM_PUBLIC_CHANNEL_ID (finished results only).

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const env = (name: string) => Deno.env.get(name) ?? "";
const SUPABASE_URL = env("SUPABASE_URL"), SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const BOT_TOKEN = env("TELEGRAM_BOT_TOKEN"), WEBHOOK_SECRET = env("TELEGRAM_WEBHOOK_SECRET");
const PUBLIC_CHANNEL = env("TELEGRAM_PUBLIC_CHANNEL_ID");
const APP_URL = env("HIDDENALPHA_APP_URL") || "https://www.hiddenalpha.app";

type Side = "LONG" | "SHORT";
export type Signal = {
  id: string; symbol: string; timeframe: string; side: Side; entry: number; stop: number; engine: string; tier: string | null;
  take_profit: number | null; status: string; source: string; signal_at: string; valid_until: string | null; filled_at: string | null;
  closed_at: string | null; current_stop: number | null; partial_price: number | null; partial_fraction: number | null; exit_price: number | null;
  exit_reason: string | null; cancel_reason: string | null; result_r: number | null; result_pct: number | null;
};
export type Kind = "new" | "open" | "tp1" | "be" | "win" | "loss" | "flat" | "expired";
type Button = { text: string; callback_data?: string; url?: string };

// ---------- IO ----------
async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
/** Functions that return nothing answer with an empty body. */
const rpc = async <T>(fn: string, args: Record<string, unknown> = {}) => {
  const text = await (await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) })).text();
  return (text ? JSON.parse(text) : null) as T;
};
const rows = async (query: string) => (await rest(`ha_signals?select=*&source=eq.live&${query}`)).json() as Promise<Signal[]>;
type Reply = { status: number; body: { ok?: boolean; result?: Record<string, unknown>; description?: string } | null };
async function telegram(method: string, payload: Record<string, unknown> | FormData): Promise<Reply> {
  const form = payload instanceof FormData;
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, { method: "POST",
    headers: form ? {} : { "Content-Type": "application/json" }, body: form ? payload : JSON.stringify(payload) });
  return { status: res.status, body: await res.json().catch(() => null) };
}
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const keyboard = (buttons?: Button[][]) => buttons?.length ? { reply_markup: { inline_keyboard: buttons } } : {};
const send = (chat: number | string, text: string, buttons?: Button[][]) =>
  telegram("sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true, ...keyboard(buttons) });

type Message = { text: string; buttons: Button[][]; card?: { id: string; kind: Kind } };
/** Send one message to many chats. The picture is drawn once, uploaded once, then reused by its file id. */
async function deliver(chats: (number | string)[], m: Message, secret: string) {
  let photo: Blob | string | null = null, sent = 0;
  if (m.card && chats.length) try {
    const res = await fetch(`${APP_URL}/card/telegram/${m.card.id}?k=${m.card.kind}`, { headers: { "x-cron-secret": secret }, signal: AbortSignal.timeout(15_000) });
    if (res.ok && res.headers.get("content-type")?.startsWith("image/")) photo = await res.blob();
    else console.error("card failed", res.status);
  } catch (e) { console.error("card failed", String(e)); }
  for (const chat of chats) {
    let r: Reply | null = null;
    if (typeof photo === "string") r = await telegram("sendPhoto", { chat_id: chat, photo, caption: m.text, parse_mode: "HTML", ...keyboard(m.buttons) });
    else if (photo) {
      const f = new FormData();
      f.set("chat_id", String(chat)); f.set("caption", m.text); f.set("parse_mode", "HTML");
      f.set("reply_markup", JSON.stringify({ inline_keyboard: m.buttons })); f.set("photo", photo, "sinyal.png");
      r = await telegram("sendPhoto", f);
      const sizes = r.body?.result?.photo as { file_id: string }[] | undefined;
      if (r.body?.ok && sizes?.length) photo = sizes[sizes.length - 1].file_id;
    }
    if (!r?.body?.ok && r?.status !== 403) r = await send(chat, m.text, m.buttons);
    if (r.body?.ok) sent++;
    else if (r.status === 403 && typeof chat === "number" && chat > 0) await rpc("ha_telegram_unlink_chat", { p_chat_id: chat }).catch(() => null);
    await wait(40); // stay under Telegram's 30 messages per second
  }
  return sent;
}

function same(a: string, b: string) {
  if (!a || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---------- wording ----------
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const px = (v: number) => { const d = v >= 1000 ? 1 : v >= 10 ? 2 : v >= 1 ? 4 : 5; return v.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }); };
const sign = (v: number, unit: string) => `${v > 0 ? "+" : ""}${v.toFixed(2)}${unit}`;
const time = (iso: string | null) => iso ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " WIB" : "-";
const isVvip = (s: Signal) => s.tier ? s.tier === "vvip" : s.engine === "swing-4h" || s.engine === "trend-d1";
const market = (s: Signal) => s.engine.startsWith("gold-") ? "Gold XAU" : "Crypto";
const coin = (s: Signal) => esc(s.symbol.replace(/USDT$/, ""));
const dirOf = (s: Signal) => s.side === "LONG" ? 1 : -1;
const pctAt = (s: Signal, price: number) => dirOf(s) * (price - Number(s.entry)) / Number(s.entry) * 100;
const riskPct = (s: Signal) => Math.abs(Number(s.entry) - Number(s.stop)) / Number(s.entry) * 100;
const maxLeverage = (s: Signal) => s.engine.startsWith("gold-") ? 50 : 5;
/** Engines that take half off at +1.5R. */
const HALF = ["swing-4h", "intraday-15m", "gold-swing-4h", "gold-trend-d1"];
const tp1 = (s: Signal) => HALF.includes(s.engine) ? Number(s.entry) + dirOf(s) * 1.5 * Math.abs(Number(s.entry) - Number(s.stop)) : null;
const held = (s: Signal) => {
  const h = (Date.parse(s.closed_at ?? "") - Date.parse(s.filled_at ?? s.signal_at)) / 36e5;
  return !Number.isFinite(h) ? "" : h < 1 ? `${Math.max(1, Math.round(h * 60))} menit` : h < 48 ? `${Math.round(h)} jam` : `${Math.round(h / 24)} hari`;
};
const title = (s: Signal) => `${s.side === "LONG" ? "🟢" : "🔴"} <b>${s.side} ${coin(s)}</b> · ${market(s)} · ${isVvip(s) ? "👑 VVIP" : "⭐ VIP"}`;
const result = (s: Signal) => `<b>${s.result_pct === null ? "" : `${sign(Number(s.result_pct), "%")} · `}${sign(Number(s.result_r ?? 0), "R")}</b>`;

export function closedKind(s: Signal): Kind {
  const r = Number(s.result_r ?? 0);
  return s.exit_reason === "breakeven" || s.exit_reason === "time" ? "flat" : r > 0 ? "win" : "loss";
}

export function compose(s: Signal, kind: Kind): Message {
  const entry = Number(s.entry), stop = Number(s.stop), half = tp1(s), target = s.take_profit === null ? null : Number(s.take_profit);
  const levels = [
    `🎯 Entry  <code>${px(entry)}</code>`,
    `🛑 Stop   <code>${px(stop)}</code>  (${sign(-riskPct(s), "%")})`,
    half !== null ? `💰 TP1    <code>${px(half)}</code>  (${sign(pctAt(s, half), "%")}, tutup 50%)` : null,
    target !== null ? `🏁 Target <code>${px(target)}</code>  (${sign(pctAt(s, target), "%")})` : "🏃 Sisanya ikut tren dengan trailing stop",
  ];
  let body: (string | null)[];
  if (kind === "new") body = ["🚨 <b>SINYAL BARU</b>", title(s), "", ...levels, "",
    `📐 Risiko 1% modal = posisi ${(1 / riskPct(s)).toLocaleString("id-ID", { maximumFractionDigits: 2 })}× modal`,
    s.valid_until ? `⏳ Berlaku sampai <b>${time(s.valid_until)}</b>` : null];
  else if (kind === "open") body = ["✅ <b>ENTRY TERISI, POSISI JALAN</b>", title(s), "", ...levels];
  else if (kind === "tp1") {
    const price = s.partial_price === null ? half ?? entry : Number(s.partial_price);
    body = ["💰 <b>TP1 KENA!</b>", title(s), "", `Setengah posisi ditutup di <code>${px(price)}</code> (<b>${sign(pctAt(s, price), "%")}</b>)`, "🏃 Sisanya lanjut dengan trailing stop"];
  } else if (kind === "be") body = ["🛡 <b>STOP PINDAH KE BREAKEVEN</b>", title(s), "", `Harga sudah bergerak +1R. Stop sekarang di sekitar entry <code>${px(entry)}</code>.`];
  else if (kind === "expired") body = ["⚪️ <b>SINYAL BATAL</b>", title(s), "",
    s.cancel_reason === "MISSED" ? "Harga keburu lari tanpa menyentuh entry." : s.cancel_reason === "SL_BEFORE_ENTRY" ? "Harga menyentuh stop sebelum entry terisi." : "Waktu habis, entry tidak tersentuh."];
  else {
    const head = kind === "win" ? s.exit_reason === "target" ? "🎉 <b>TARGET KENA!</b>" : "🎉 <b>PROFIT, TRAILING STOP</b>"
      : kind === "loss" ? s.exit_reason === "trail" ? "↩️ <b>TRAILING STOP</b>" : "⛔ <b>STOP LOSS</b>"
      : s.exit_reason === "time" ? "⏱ <b>DITUTUP, WAKTU HABIS</b>" : "🛡 <b>DITUTUP DI BREAKEVEN</b>";
    body = [head, title(s), "", `Hasil: ${result(s)}${kind === "win" ? " 🚀" : ""}`,
      s.exit_price === null ? null : `<code>${px(entry)}</code> → <code>${px(Number(s.exit_price))}</code>`, `⏱ Ditahan ${held(s)}`];
  }
  const open = { text: "🔎 Detail", url: `${APP_URL}/signals/${s.id}` };
  const buttons = ["new", "open", "tp1", "be"].includes(kind)
    ? [[{ text: "📊 Cek sekarang", callback_data: `st:${s.id}` }, { text: "🧮 Hitung posisi", callback_data: `sz:${s.id}` }], [open]]
    : [[open]];
  return { text: body.filter((x): x is string => x !== null).join("\n"), buttons, card: { id: s.id, kind } };
}

/** Several signals from the same candle: one message, one button per coin. */
export function composeBatch(list: Signal[]): Message {
  if (list.length === 1) return compose(list[0], list[0].status === "OPEN" ? "open" : "new");
  const lines = list.map(s => `${s.side === "LONG" ? "🟢" : "🔴"} <b>${s.side} ${coin(s)}</b>\n     🎯 <code>${px(Number(s.entry))}</code>  🛑 <code>${px(Number(s.stop))}</code>`);
  const all = list.map(s => ({ text: `📊 ${s.symbol.replace(/USDT$/, "")}`, callback_data: `st:${s.id}` }));
  const buttons: Button[][] = [];
  for (let i = 0; i < all.length; i += 3) buttons.push(all.slice(i, i + 3));
  return { text: [`🚨 <b>${list.length} SINYAL BARU</b> · ${market(list[0])} · ${isVvip(list[0]) ? "👑 VVIP" : "⭐ VIP"}`, "", ...lines, "", "Tekan nama koin untuk cek kondisinya sekarang."].join("\n"),
    buttons: [...buttons, [{ text: "🔎 Buka semua sinyal", url: `${APP_URL}/signals` }]] };
}

/** Popup text: Telegram allows 200 characters. */
export function statusText(s: Signal, price: number): string {
  if (!["OPEN", "PENDING"].includes(s.status)) return `${s.side} ${coin(s)} sudah selesai. Hasil ${sign(Number(s.result_pct ?? 0), "%")} (${sign(Number(s.result_r ?? 0), "R")}).`;
  const stop = Number(s.current_stop ?? s.stop), left = Math.abs(price - stop) / price * 100;
  if (s.status === "PENDING") return `⏳ ${s.side} ${coin(s)}\nHarga ${px(price)}, menunggu entry ${px(Number(s.entry))} (jarak ${(Math.abs(price - Number(s.entry)) / price * 100).toFixed(2)}%).`;
  const p = pctAt(s, price);
  return `${p >= 0 ? "🟢" : "🔴"} ${s.side} ${coin(s)}: ${sign(p, "%")} (${sign(p / riskPct(s), "R")})\nHarga ${px(price)}\nStop ${px(stop)}, jarak ${left.toFixed(2)}%${s.partial_price !== null ? "\nTP1 sudah diambil" : ""}`;
}
export function sizeText(s: Signal, capital: number): string {
  const risk = capital * 0.01, size = risk / (riskPct(s) / 100), lev = Math.max(1, Math.ceil(size / capital)), max = maxLeverage(s);
  const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v < 100 ? 2 : 0 })}`;
  const qty = size / Number(s.entry);
  if (lev > max) return `Stop terlalu dekat: risiko 1% butuh leverage di atas ${max}x. Kecilkan risikonya.`;
  return `🧮 ${coin(s)}, modal ${usd(capital)}\nPosisi ${usd(size)} (${qty.toLocaleString("en-US", { maximumSignificantDigits: 4 })} ${coin(s)})\nLeverage minimal ${lev}x\nKalau kena stop: rugi ${usd(risk)} (1%)`;
}

/** In a channel everyone shares the buttons, so the popup lists a few account sizes at once. */
export function sizeTable(s: Signal): string {
  const times = 1 / riskPct(s), lev = Math.max(1, Math.ceil(times)), max = maxLeverage(s);
  if (lev > max) return `Stop terlalu dekat: risiko 1% butuh leverage di atas ${max}x. Kecilkan risikonya.`;
  const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: v < 100 ? 1 : 0 })}`;
  return [`🧮 ${coin(s)}, risiko 1%, leverage min ${lev}x`, ...[100, 500, 1000, 5000, 10000].map(c => `Modal ${usd(c)} → posisi ${usd(c * times)}`)].join("\n");
}

// ---------- who gets what ----------
type Tier = "vip" | "vvip";
type Config = { mode: string; channel_vip?: string; channel_vvip?: string; invite_vip?: string; invite_vvip?: string };
const config = () => rpc<Config>("ha_telegram_config");
const chatsOf = async (vvip: boolean) => (await rpc<{ chat_id: number }[]>("ha_telegram_recipients_tier", { p_tier: vvip ? "vvip" : "vip" })).map(x => x.chat_id);
const admins = async () => (await rpc<{ chat_id: number }[]>("ha_admin_telegram_chats")).map(x => x.chat_id);
async function levelOf(chat: number) {
  const [vip, vvip, admin] = await Promise.all([chatsOf(false), chatsOf(true), admins().catch(() => [] as number[])]);
  return admin.includes(chat) || vvip.includes(chat) ? 2 : vip.includes(chat) ? 1 : 0;
}
const mayRead = (level: number, s: Signal) => !["OPEN", "PENDING"].includes(s.status) || level >= (isVvip(s) ? 2 : 1);

async function prices(symbols: string[]) {
  const out = new Map<string, number>();
  await Promise.all([...new Set(symbols)].map(async symbol => {
    try {
      const r = await fetch(`https://api.bybit.id/v5/market/tickers?category=linear&symbol=${encodeURIComponent(symbol)}`, { signal: AbortSignal.timeout(5000) });
      const p = Number((await r.json())?.result?.list?.[0]?.lastPrice);
      if (p > 0) out.set(symbol, p);
    } catch { /* shown as unavailable */ }
  }));
  return out;
}

// ---------- Telegram updates ----------
type Rights = { status?: string; can_post_messages?: boolean; can_invite_users?: boolean; can_restrict_members?: boolean };
type Update = {
  chat_join_request?: { chat: Chat; from: { id: number }; user_chat_id: number };
  my_chat_member?: { chat?: Chat; from?: { id: number }; new_chat_member?: Rights };
  message?: { chat?: Chat; from?: { username?: string }; text?: string };
  callback_query?: { id: string; data?: string; from: { id: number }; message?: { message_id: number; chat: Chat } };
};
type Chat = { id: number; title?: string; type?: string; username?: string };

async function onButton(q: NonNullable<Update["callback_query"]>) {
  const popup = (text: string) => telegram("answerCallbackQuery", { callback_query_id: q.id, text: text.slice(0, 200), show_alert: true });
  const [action, id = "", amount] = (q.data ?? "").split(":");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return popup("Tombol ini sudah tidak berlaku.");
  const [s] = await rows(`id=eq.${id}`);
  if (!s) return popup("Sinyal tidak ditemukan.");
  if (!mayRead(await levelOf(q.from.id), s)) return popup("Paketmu belum mencakup sinyal ini.");
  if (action === "st") {
    const p = (await prices([s.symbol])).get(s.symbol);
    return popup(p === undefined && ["OPEN", "PENDING"].includes(s.status) ? "Harga belum tersedia, coba lagi sebentar." : statusText(s, p ?? 0));
  }
  if (action === "sz" && amount) return popup(sizeText(s, Number(amount)));
  if (action === "sz" && q.message?.chat.type !== "private") return popup(sizeTable(s));
  if (action === "sz" || action === "bk") {
    const base = compose(s, "open").buttons;
    if (q.message) await telegram("editMessageReplyMarkup", { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: action === "bk" ? base
      : [[100, 500, 1000].map(v => ({ text: `$${v}`, callback_data: `sz:${id}:${v}` })), [2500, 5000, 10000].map(v => ({ text: `$${v}`, callback_data: `sz:${id}:${v}` })), [{ text: "⬅️ Kembali", callback_data: `bk:${id}` }]] } });
    return telegram("answerCallbackQuery", { callback_query_id: q.id, text: action === "sz" ? "Pilih modalmu" : "" });
  }
  return popup("Tombol ini sudah tidak berlaku.");
}

const invitation = (tier: Tier, link: string): [string, Button[][]] => [
  `${tier === "vvip" ? "👑" : "⭐"} <b>Channel ${tier.toUpperCase()} kamu sudah siap</b>\n\nSemua sinyal dan update posisi masuk ke sana. Tekan tombol di bawah, lalu <b>Request to Join</b>. Kamu langsung diterima otomatis.`,
  [[{ text: `Masuk channel ${tier.toUpperCase()}`, url: link }]]];
async function invite(chat: number, tier: Tier, c: Config) {
  const link = c[`invite_${tier}`];
  if (!link) return false;
  const r = await send(chat, ...invitation(tier, link));
  if (r.body?.ok) await rpc("ha_telegram_channel_mark", { p_chat: chat, p_tier: tier, p_event: "invited" });
  return Boolean(r.body?.ok);
}

/** The bot was added to a channel. Only an admin of Hidden Alpha can connect one. */
async function onChannel(m: NonNullable<Update["my_chat_member"]>) {
  const owner = m.from?.id, chat = m.chat, me = m.new_chat_member;
  if (!owner || !chat || me?.status !== "administrator" || !(await admins()).includes(owner)) return;
  const name = chat.title ?? "", tier: Tier | null = /vvip/i.test(name) ? "vvip" : /vip/i.test(name) ? "vip" : null;
  if (!tier) return send(owner, `Channel <b>${esc(name)}</b> belum tersambung: namanya harus mengandung VIP atau VVIP.`);
  const lacking = [me.can_post_messages ? "" : "Post Messages", me.can_invite_users ? "" : "Add Subscribers"].filter(Boolean);
  if (lacking.length) return send(owner, `Channel <b>${esc(name)}</b> belum tersambung. Aktifkan izin bot: ${lacking.join(", ")}.`);
  const link = await telegram("createChatInviteLink", { chat_id: chat.id, name: "Member Hidden Alpha", creates_join_request: true });
  const url = link.body?.result?.invite_link;
  if (typeof url !== "string") return send(owner, `Channel <b>${esc(name)}</b> belum tersambung: ${esc(link.body?.description ?? "link masuk gagal dibuat")}.`);
  await rpc("ha_telegram_set_channel", { p_tier: tier, p_chat: chat.id, p_link: url });
  return send(owner, `✅ Channel <b>${esc(name)}</b> tersambung sebagai <b>${tier.toUpperCase()}</b>.${me.can_restrict_members ? "" : "\n\n⚠️ Bot belum punya izin mengeluarkan member."}`);
}

async function onJoin(j: NonNullable<Update["chat_join_request"]>) {
  const c = await config(), id = String(j.chat.id), tier: Tier | null = id === c.channel_vvip ? "vvip" : id === c.channel_vip ? "vip" : null;
  if (!tier) return;
  const ok = await levelOf(j.from.id) >= (tier === "vvip" ? 2 : 1);
  const r = await telegram(ok ? "approveChatJoinRequest" : "declineChatJoinRequest", { chat_id: j.chat.id, user_id: j.from.id });
  if (ok && r.body?.ok) return rpc("ha_telegram_channel_mark", { p_chat: j.from.id, p_tier: tier, p_event: "joined" });
  if (!ok) return send(j.user_chat_id, `Channel ${tier.toUpperCase()} hanya untuk member ${tier.toUpperCase()}. Hubungkan akun Hidden Alpha kamu dulu di halaman Akun.`,
    [[{ text: "Buka halaman Akun", url: `${APP_URL}/account` }], [{ text: "Lihat paket", url: `${APP_URL}/billing` }]]);
}

/** Hourly: invite members who gained a plan, remove those whose plan ended. */
async function sweep() {
  const c = await config();
  if (c.mode !== "channel") return { sent: 0, skipped: "mode dm" };
  let invited = 0, removed = 0;
  for (const p of await rpc<{ chat_id: number; tier: Tier; action: string }[]>("ha_telegram_channel_plan")) {
    if (p.action === "invite") { if (await invite(p.chat_id, p.tier, c)) invited++; }
    else {
      const channel = c[`channel_${p.tier}`];
      if (!channel) continue;
      // Ban then unban: the person leaves now and can join again after renewing.
      const r = await telegram("banChatMember", { chat_id: channel, user_id: p.chat_id });
      if (!r.body?.ok) { console.error("remove failed", r.body?.description); continue; }
      await telegram("unbanChatMember", { chat_id: channel, user_id: p.chat_id, only_if_banned: true });
      await rpc("ha_telegram_channel_mark", { p_chat: p.chat_id, p_tier: p.tier, p_event: "removed" });
      removed++;
    }
    await wait(60);
  }
  return { invited, removed };
}

async function onUpdate(u: Update) {
  if (u.my_chat_member?.chat?.type === "channel") return onChannel(u.my_chat_member);
  if (u.chat_join_request) return onJoin(u.chat_join_request);
  if (u.callback_query) return onButton(u.callback_query);
  const chat = u.message?.chat, text = (u.message?.text ?? "").trim();
  if (!chat?.id || chat.type !== "private") return;
  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1] ?? "";
    const account = [[{ text: "Buka halaman Akun", url: `${APP_URL}/account` }]];
    if (!/^[a-f0-9]{24}$/.test(code)) return send(chat.id, "👋 Halo! Untuk menerima sinyal, buka <b>Akun</b> di Hidden Alpha lalu tekan <b>Hubungkan Telegram</b>.", account);
    const linked = await rpc<string>("ha_telegram_redeem", { p_code: code, p_chat_id: chat.id, p_username: u.message?.from?.username ?? null });
    if (linked === "linked") {
      const c = await config();
      if (c.mode !== "channel") return send(chat.id, "✅ <b>Terhubung!</b>\n\nKamu akan menerima sinyal baru, update posisi, dan hasilnya sesuai paketmu.\nKetik /stop untuk berhenti.");
      const level = await levelOf(chat.id);
      if (!level) return send(chat.id, "✅ <b>Terhubung!</b>\n\nChannel sinyal terbuka begitu paket VIP atau VVIP kamu aktif. Link masuknya dikirim ke sini.", [[{ text: "Lihat paket", url: `${APP_URL}/billing` }]]);
      await send(chat.id, "✅ <b>Terhubung!</b>");
      return invite(chat.id, level === 2 ? "vvip" : "vip", c);
    }
    return send(chat.id, "Link ini sudah kedaluwarsa atau sudah dipakai. Buat link baru di halaman Akun.", account);
  }
  if (text === "/stop") { await rpc("ha_telegram_unlink_chat", { p_chat_id: chat.id }); return send(chat.id, "🔕 Alert dihentikan. Hubungkan lagi kapan saja dari halaman Akun."); }
  return send(chat.id, "Ketik /stop untuk berhenti menerima alert.");
}

// ---------- database events ----------
/** VIP signals go to both channels, VVIP signals only to the VVIP channel. */
export const channelsOf = (c: Config, vvip: boolean) => [vvip ? "" : c.channel_vip, c.channel_vvip].filter((x): x is string => Boolean(x));
async function targets(vvip: boolean, closed = false): Promise<(number | string)[]> {
  const c = await config(), channels = channelsOf(c, vvip);
  return [...(c.mode === "channel" && channels.length ? channels : await chatsOf(vvip)), ...(closed && PUBLIC_CHANNEL ? [PUBLIC_CHANNEL] : [])];
}
async function onBatch(ids: string[], secret: string) {
  const safe = ids.filter(id => /^[0-9a-f-]{36}$/i.test(id));
  if (!safe.length) return { sent: 0 };
  const fresh = (await rows(`id=in.(${safe.join(",")})`)).filter(s => s.status === "OPEN" || s.status === "PENDING" && (!s.valid_until || Date.parse(s.valid_until) > Date.now()));
  let sent = 0;
  for (const vvip of [false, true]) {
    const list = fresh.filter(s => isVvip(s) === vvip).sort((a, b) => a.symbol.localeCompare(b.symbol));
    if (list.length) sent += await deliver(await targets(vvip), composeBatch(list), secret);
  }
  return { sent, count: fresh.length };
}
async function onSignal(type: string, id: string, secret: string) {
  const [s] = await rows(`id=eq.${encodeURIComponent(id)}`);
  if (!s) return { sent: 0 };
  const kind: Kind | undefined = type === "closed" ? closedKind(s) : ({ opened: "open", tp1: "tp1", breakeven: "be", expired: "expired" } as Record<string, Kind>)[type];
  return kind ? { sent: await deliver(await targets(isVvip(s), type === "closed"), compose(s, kind), secret) } : { sent: 0 };
}
/** Private Analyst: forward a chat message to the other side's Telegram. */
async function onChat(id: string) {
  const [m] = await (await rest(`ha_chat_messages?id=eq.${encodeURIComponent(id)}&select=user_id,sender,body`)).json() as { user_id: string; sender: string; body: string }[];
  if (!m) return { sent: 0 };
  const text = esc(m.body.slice(0, 900)), user = m.sender === "user";
  const chats = user ? await admins() : (await (await rest(`telegram_links?user_id=eq.${m.user_id}&select=chat_id`)).json() as { chat_id: number }[]).map(x => x.chat_id);
  const [who] = user ? await (await rest(`profiles?id=eq.${m.user_id}&select=email,display_name`)).json() as { email: string | null; display_name: string | null }[] : [];
  return { sent: await deliver(chats, { text: user ? `💬 <b>Pesan baru</b> dari ${esc(who?.display_name || who?.email || "pelanggan")}\n\n${text}` : `💬 <b>Balasan dari analyst Hidden Alpha</b>\n\n${text}`,
    buttons: [[{ text: "Balas", url: `${APP_URL}/analyst${user ? `?u=${m.user_id}` : ""}` }]] }, "") };
}

/** One example of every message, built from real signals, to the admin's own chat only. */
async function demo(secret: string, toChannels: boolean) {
  const own = await admins(), c = await config();
  const to = (vvip: boolean) => toChannels ? channelsOf(c, vvip) : own;
  if (!to(true).length) return { sent: 0, error: toChannels ? "Channel belum tersambung" : "Admin belum menghubungkan Telegram" };
  const last = async (q: string) => (await rows(`${q}&order=signal_at.desc&limit=1`))[0];
  const half = await last("engine=eq.swing-4h&partial_price=not.is.null&exit_reason=eq.trail&result_r=gt.1"), open = await last("tier=eq.vip&engine=eq.swing-4h&status=eq.OPEN");
  const plan: [Signal | undefined, Kind, string][] = [
    [open ?? half, "new", "Sinyal baru VIP"], [await last("tier=eq.vvip&engine=eq.trend-d1&status=eq.OPEN"), "new", "Sinyal baru VVIP"],
    [open ?? half, "open", "Entry terisi"], [half, "tp1", "TP1 kena"], [await last("engine=eq.swing-4h&exit_reason=eq.breakeven"), "be", "Stop pindah ke breakeven"],
    [half, "win", "Profit VIP"], [await last("tier=eq.vvip&exit_reason=eq.target&engine=like.gold-*"), "win", "Profit VVIP"],
    [await last("tier=eq.vip&engine=eq.swing-4h&exit_reason=eq.stop"), "loss", "Stop loss VIP"], [await last("tier=eq.vvip&exit_reason=eq.stop"), "loss", "Stop loss VVIP"],
    [await last("engine=eq.swing-4h&exit_reason=eq.breakeven"), "flat", "Ditutup di breakeven"], [await last("status=eq.EXPIRED"), "expired", "Sinyal batal"],
  ];
  let sent = 0;
  const skipped: string[] = [];
  const tag = (m: Message, label: string) => ({ ...m, text: `🧪 <i>TES: ${label}</i>\n\n${m.text}` });
  for (const [s, kind, label] of plan) {
    if (!s) { skipped.push(label); continue; }
    sent += await deliver(to(isVvip(s)), tag(compose({ ...s, valid_until: kind === "new" ? new Date(Date.now() + 12 * 36e5).toISOString() : s.valid_until }, kind), label), secret);
    await wait(300);
  }
  const batch = await rows("tier=eq.vip&engine=eq.swing-4h&order=signal_at.desc&limit=3");
  if (batch.length > 1) sent += await deliver(to(false), tag(composeBatch(batch), "Beberapa sinyal sekaligus"), secret);
  return { sent, skipped };
}

Deno.serve(async req => {
  if (req.method !== "POST") return new Response("ok");
  if (!BOT_TOKEN) return Response.json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not set" }, { status: 503 });
  const hook = req.headers.get("x-telegram-bot-api-secret-token");
  if (hook !== null) {
    if (!same(hook, WEBHOOK_SECRET)) return Response.json({ ok: false }, { status: 401 });
    try { await onUpdate(await req.json()); } catch (e) { console.error("telegram update failed", String(e)); }
    return Response.json({ ok: true }); // always 200 so Telegram does not retry forever
  }
  const secret = req.headers.get("x-cron-secret") ?? "";
  if (secret.length < 32 || await rpc<boolean>("ha_verify_cron_secret", { p_secret: secret }).catch(() => false) !== true) return Response.json({ ok: false }, { status: 401 });
  const b = await req.json().catch(() => ({})) as { action?: string; to?: string; type?: string; id?: string; ids?: unknown[] };
  try {
    if (b.action === "setup") {
      if (WEBHOOK_SECRET.length < 32) return Response.json({ ok: false, error: "TELEGRAM_WEBHOOK_SECRET must be at least 32 characters" }, { status: 400 });
      const r = await telegram("setWebhook", { url: `${SUPABASE_URL}/functions/v1/telegram-bot`, secret_token: WEBHOOK_SECRET, allowed_updates: ["message", "my_chat_member", "callback_query", "chat_join_request"] });
      const me = await telegram("getMe", {});
      return Response.json({ ok: Boolean(r.body?.ok), webhook: r.body?.description, username: me.body?.result?.username ?? null });
    }
    const out = b.action === "demo" ? await demo(secret, b.to === "channels") : b.action === "sweep" ? await sweep()
      : b.type === "new-batch" && Array.isArray(b.ids) ? await onBatch(b.ids.filter((x): x is string => typeof x === "string"), secret)
      : typeof b.id !== "string" ? null : b.type === "chat" ? await onChat(b.id) : await onSignal(b.type ?? "", b.id, secret);
    return out ? Response.json({ ok: true, ...out }) : Response.json({ ok: false, error: "bad request" }, { status: 400 });
  } catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 200) }, { status: 502 }); }
});
