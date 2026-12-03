// Supabase Edge Function `telegram-bot` (deploy with verify_jwt = false).
//
// Three callers, each authenticated separately:
//  1. Telegram (webhook updates): header x-telegram-bot-api-secret-token must
//     equal TELEGRAM_WEBHOOK_SECRET. Handles /start <code> (link account) and /stop.
//  2. The database trigger on ha_signals: header x-cron-secret, checked by the
//     service-role-only RPC ha_verify_cron_secret. Body {type: "new"|"closed", id}.
//  3. One-time setup, same x-cron-secret: body {action: "setup"} registers the
//     webhook with Telegram and returns the bot username.
//
// Secrets (Supabase → Edge Functions → Secrets): TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET.

declare const Deno: { env: { get(name: string): string | undefined }; serve(h: (req: Request) => Response | Promise<Response>): void };

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const BOT_TOKEN = Deno.env.get("TELEGRAM_BOT_TOKEN") ?? "";
const WEBHOOK_SECRET = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") ?? "";
const APP_URL = Deno.env.get("HIDDENALPHA_APP_URL") ?? "https://hiddenalpha.vercel.app";

type Signal = {
  id: string; symbol: string; timeframe: string; side: "LONG" | "SHORT"; entry: number; stop: number;
  take_profit: number; take_profit_2: number | null; leverage: number | null; status: string;
  signal_at: string; closed_at: string | null; result_r: number | null; source: string; valid_until: string | null;
  engine?: string; exit_level?: number | null; exit_reason?: string | null;
};

async function rest(path: string, init: RequestInit = {}) {
  const headers: Record<string, string> = { apikey: SERVICE_KEY, "Content-Type": "application/json" };
  if (!SERVICE_KEY.startsWith("sb_")) headers.Authorization = `Bearer ${SERVICE_KEY}`;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...init, headers });
  if (!res.ok) throw new Error(`PostgREST ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}
const rpc = async (fn: string, args: Record<string, unknown>) =>
  (await rest(`rpc/${fn}`, { method: "POST", body: JSON.stringify(args) })).json();

async function telegram(method: string, payload: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
  });
  return { status: res.status, body: await res.json().catch(() => null) as { ok?: boolean; result?: Record<string, unknown>; description?: string } | null };
}
const send = (chatId: number, text: string) =>
  telegram("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true });

function constantTimeEqual(a: string, b: string) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function cronAllowed(req: Request) {
  const provided = req.headers.get("x-cron-secret") ?? "";
  if (provided.length < 32) return false;
  try { return (await rpc("ha_verify_cron_secret", { p_secret: provided })) === true; } catch { return false; }
}

const px = (v: number | null | undefined) => {
  if (v === null || v === undefined) return "—";
  const n = Number(v);
  const digits = n >= 1000 ? 1 : n >= 10 ? 2 : n >= 1 ? 4 : 6;
  return n.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
};
const wib = (iso: string | null) => iso
  ? new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + " WIB"
  : "—";
const wibClock = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { timeZone: "Asia/Jakarta", hour: "2-digit", minute: "2-digit" });
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Size from risk: 1% of equity at risk -> notional multiple of equity; leverage never above 5x. */
function sizing(s: Signal) {
  const e = Number(s.entry), st = Number(s.stop);
  const d = e > 0 ? (Math.abs(e - st) / e) * 100 : 0;
  if (!(d > 0)) return null;
  const x = 1 / d, lev = Math.max(1, Math.ceil(x));
  const size = x.toLocaleString("id-ID", { maximumFractionDigits: 1 });
  return lev <= 5
    ? `Ukuran: risiko 1% modal = posisi ${size}× modal (jarak SL ${d.toFixed(2)}%, lev ${lev}x)`
    : `Ukuran: jarak SL ${d.toFixed(2)}% sangat dekat, risiko 1% butuh lev > 5x. Kecilkan risikonya.`;
}

export function formatNew(s: Signal) {
  const icon = s.side === "LONG" ? "🟢" : "🔴";
  const trend = s.engine === "trend-d1";
  const lines: (string | null)[] = [
    `${icon} <b>${s.side} ${esc(s.symbol)}</b> · ${esc(s.timeframe)}`,
    "",
    `Entry: <code>${px(s.entry)}</code>`,
    s.take_profit !== null ? `TP1: <code>${px(s.take_profit)}</code>` : null,
    s.take_profit_2 ? `TP2: <code>${px(s.take_profit_2)}</code>` : null,
    `SL: <code>${px(s.stop)}</code>`,
    trend ? `Exit: trailing, keluar saat close harian ${s.side === "LONG" ? "di bawah" : "di atas"} <code>${px(s.exit_level ?? null)}</code> (${s.side === "LONG" ? "low" : "high"} 10 hari, ikut bergerak)` : null,
    sizing(s),
    `Waktu: ${wib(s.signal_at)}`,
    trend ? "⏱ Sinyal harian: masuk di sekitar harga entry. Kalau harga sudah lari jauh, lewati." : null,
    !trend && s.valid_until ? `⏳ <b>Valid sampai ${wibClock(s.valid_until)} WIB</b> (±1 jam). Kalau entry belum tersentuh sampai jam itu, sinyal tidak valid.` : null,
    "",
    "<i>Sinyal berbasis aturan, bukan saran keuangan. Atur ukuran posisi di Risk Manager.</i>",
    `${APP_URL}/signals`,
  ];
  return lines.filter((line): line is string => line !== null).join("\n");
}

export function formatClosed(s: Signal) {
  const r = s.result_r === null ? null : Number(s.result_r);
  const head = s.exit_reason === "channel" ? ((s.result_r ?? 0) > 0 ? "✅ Exit trailing" : "↩️ Exit trailing")
    : s.exit_reason === "stop" ? "❌ Stop kena"
    : s.status === "WIN" ? "✅ Take profit" : s.status === "LOSS" ? "❌ Stop loss" : "⏱ Ditutup (waktu habis)";
  return [
    `${head}: <b>${s.side} ${esc(s.symbol)}</b> · ${esc(s.timeframe)}`,
    r === null ? "" : `Hasil: <b>${r >= 0 ? "+" : ""}${r.toFixed(2)}R</b>`,
    `Dibuka ${wib(s.signal_at)} · ditutup ${wib(s.closed_at)}`,
  ].filter(Boolean).join("\n");
}

async function handleUpdate(update: Record<string, unknown>) {
  const message = update.message as { chat?: { id: number; type?: string }; from?: { username?: string }; text?: string } | undefined;
  const chatId = message?.chat?.id;
  const text = (message?.text ?? "").trim();
  if (!chatId || message?.chat?.type !== "private") return;

  if (text.startsWith("/start")) {
    const code = text.split(/\s+/)[1] ?? "";
    if (!/^[a-f0-9]{24}$/.test(code)) {
      await send(chatId, `Halo! Untuk menerima alert, buka <b>Akun</b> di Hidden Alpha lalu tekan <b>Hubungkan Telegram</b>.\n${APP_URL}/account`);
      return;
    }
    const result = await rpc("ha_telegram_redeem", { p_code: code, p_chat_id: chatId, p_username: message?.from?.username ?? null });
    await send(chatId, result === "linked"
      ? "✅ Terhubung. Kamu akan menerima setiap sinyal baru dan hasilnya, plus alert Radar untuk koin favoritmu, selama langganan atau trial aktif.\n\nAtur alert favorit di halaman Radar. Ketik /stop untuk berhenti."
      : `Link ini sudah kedaluwarsa atau sudah dipakai. Buat link baru di ${APP_URL}/account`);
    return;
  }
  if (text === "/stop") {
    await rpc("ha_telegram_unlink_chat", { p_chat_id: chatId });
    await send(chatId, "Alert dihentikan. Kamu bisa menghubungkan lagi kapan saja dari halaman Akun.");
    return;
  }
  await send(chatId, "Perintah: /stop untuk berhenti menerima alert.");
}

async function broadcast(type: "new" | "closed", id: string) {
  const rows = await (await rest(`ha_signals?id=eq.${encodeURIComponent(id)}&select=*`)).json() as Signal[];
  const s = rows[0];
  if (!s || s.source !== "live") return { sent: 0 };
  const text = type === "new" ? formatNew(s) : formatClosed(s);
  const recipients = await rpc("ha_telegram_recipients", {}) as { chat_id: number }[];
  let sent = 0;
  for (const { chat_id } of recipients) {
    const r = await send(chat_id, text);
    if (r.body?.ok) sent++;
    // 403 = user blocked the bot: stop sending to that chat.
    else if (r.status === 403) await rpc("ha_telegram_unlink_chat", { p_chat_id: chat_id }).catch(() => null);
    await new Promise(res => setTimeout(res, 40)); // stay well under Telegram's 30 msg/s
  }
  return { sent, recipients: recipients.length };
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("ok");
  if (!BOT_TOKEN) return Response.json({ ok: false, error: "TELEGRAM_BOT_TOKEN is not set" }, { status: 503 });

  const telegramHeader = req.headers.get("x-telegram-bot-api-secret-token");
  if (telegramHeader !== null) {
    if (!constantTimeEqual(telegramHeader, WEBHOOK_SECRET)) return Response.json({ ok: false }, { status: 401 });
    try { await handleUpdate(await req.json()); } catch (e) { console.error("telegram update failed", String(e)); }
    return Response.json({ ok: true }); // always 200 so Telegram does not retry forever
  }

  if (!(await cronAllowed(req))) return Response.json({ ok: false }, { status: 401 });
  const body = await req.json().catch(() => ({})) as { action?: string; type?: string; id?: string };

  if (body.action === "setup") {
    if (WEBHOOK_SECRET.length < 32) return Response.json({ ok: false, error: "TELEGRAM_WEBHOOK_SECRET must be at least 32 characters" }, { status: 400 });
    const hook = await telegram("setWebhook", {
      url: `${SUPABASE_URL}/functions/v1/telegram-bot`, secret_token: WEBHOOK_SECRET,
      allowed_updates: ["message"], drop_pending_updates: true,
    });
    const me = await telegram("getMe", {});
    return Response.json({ ok: Boolean(hook.body?.ok), webhook: hook.body?.description, username: me.body?.result?.username ?? null });
  }
  if ((body.type === "new" || body.type === "closed") && typeof body.id === "string") {
    try { return Response.json({ ok: true, ...(await broadcast(body.type, body.id)) }); }
    catch (e) { return Response.json({ ok: false, error: String(e).slice(0, 200) }, { status: 502 }); }
  }
  return Response.json({ ok: false, error: "bad request" }, { status: 400 });
});
