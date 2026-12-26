"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Loader2, Send } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { telegramLinks } from "@/lib/telegram/links";
import { useI18n } from "@/components/i18n/provider";

export type TelegramLink = { username: string | null; linkedAt: string };

/** The code is valid for 15 minutes in the database; stop a little earlier. */
const CODE_MS = 14 * 60_000, POLL_MS = 3_000;

/**
 * Opens the bot with a one-time code. A computer may block the new tab or have no Telegram app,
 * so the other routes stay on screen, and the page notices by itself when the bot has linked.
 */
export default function TelegramConnect({ userId, bot, onLinked, className = "ha-btn-primary" }: {
  userId: string; bot: string; onLinked: (link: TelegramLink) => void; className?: string;
}) {
  const a = useI18n().t.account;
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const linked = useRef(onLinked);
  useEffect(() => { linked.current = onLinked; }, [onLinked]);

  useEffect(() => {
    if (!code) return;
    const db = createClient(), until = Date.now() + CODE_MS;
    let stopped = false, timer = 0;
    const check = async () => {
      if (stopped) return;
      if (Date.now() > until) { setCode(null); setError(a.telegramExpired); return; }
      if (document.visibilityState === "visible") {
        const { data } = await db.from("telegram_links").select("username,linked_at").eq("user_id", userId).maybeSingle();
        if (stopped) return;
        if (data) { linked.current({ username: data.username, linkedAt: data.linked_at }); return; }
      }
      timer = window.setTimeout(check, POLL_MS);
    };
    timer = window.setTimeout(check, POLL_MS);
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [code, userId, a.telegramExpired]);

  async function connect() {
    setBusy(true); setError(""); setCopied(false);
    const { data, error: failed } = await createClient().rpc("ha_telegram_link_code");
    setBusy(false);
    if (failed || typeof data !== "string") { setError(a.linkFailed); return; }
    setCode(data);
    window.open(telegramLinks(bot, data).app, "_blank", "noopener");
  }

  const links = code ? telegramLinks(bot, code) : null;
  async function copy() {
    if (!links) return;
    try { await navigator.clipboard.writeText(links.command); setCopied(true); } catch { /* the text can still be selected */ }
  }

  return <div className="space-y-3">
    {!links ? <button type="button" onClick={() => void connect()} disabled={busy} className={className}>
      {busy ? <Loader2 size={14} className="animate-spin"/> : <Send size={14}/>} {a.connect}</button>
    : <div className="space-y-3 rounded-xl border border-[var(--ha-line-strong)] p-4 text-left">
        <p role="status" className="flex items-center gap-2 text-[13px]"><Loader2 size={14} className="shrink-0 animate-spin text-[var(--ha-cyan)]"/> {a.telegramWaiting}</p>
        <div className="flex flex-wrap gap-2">
          <a href={links.app} target="_blank" rel="noopener noreferrer" className="ha-btn-primary"><Send size={14}/> {a.telegramOpenApp}</a>
          <a href={links.web} target="_blank" rel="noopener noreferrer" className="ha-btn-ghost"><ExternalLink size={14}/> {a.telegramOpenWeb}</a>
        </div>
        <div>
          <p className="text-[12px] leading-5 text-[var(--ha-muted)]">{a.telegramManual(bot)}</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 select-all break-all rounded-lg bg-[var(--ha-bg)] px-3 py-2 text-[12px]">{links.command}</code>
            <button type="button" onClick={() => void copy()} aria-label={a.telegramCopy} className="ha-btn-ghost shrink-0">{copied ? <Check size={14}/> : <Copy size={14}/>}</button>
          </div>
        </div>
      </div>}
    {error && <p role="alert" className="text-[12px] text-[var(--ha-bear)]">{error}</p>}
  </div>;
}
