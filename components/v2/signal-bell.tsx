"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Bell, BellRing, Check, Lock, Newspaper, Telescope } from "lucide-react";
import { TierBadge } from "./tier-badge";
import type { SignalTeaser } from "@/lib/trading/v2/signal-feed";
import { isUnreadSignal, latestSeenSignal } from "@/lib/trading/v2/notification-read";
import { canNotifyNew } from "@/lib/trading/v2/feed-lifecycle";
import { isGoldEngine, stopDistancePct, type FeedSignal } from "@/lib/trading/v2/signal-feed";
import type { Dictionary } from "@/lib/i18n/dictionary";
import type { Locale } from "@/lib/i18n/locale";
import { cancelText, feedErrorText, pendingText, sizeText } from "@/lib/i18n/trade-copy";
import { formatPrice, timeAgo, useSignalFeed } from "./use-signal-feed";
import { useI18n } from "@/components/i18n/provider";
import { contentHref, type ContentAlert } from "@/lib/content-alerts";
import { useContentAlerts } from "./use-content-alerts";

const SEEN_KEY = "hiddenalpha:v2:signals-last-seen";
/** Posts keep their own watermark: a late signal must not count as read because newer news was opened. */
const CONTENT_SEEN_KEY = "hiddenalpha:v2:content-last-seen";
const SEEN_EVENT = "hiddenalpha:v2:signals-seen";

function subscribe(cb: () => void) {
  window.addEventListener(SEEN_EVENT, cb); window.addEventListener("storage", cb);
  return () => { window.removeEventListener(SEEN_EVENT, cb); window.removeEventListener("storage", cb); };
}
let memorySeen = "";
const readSeen = () => { try { return latestSeenSignal(memorySeen, [{ signalAt: window.localStorage.getItem(SEEN_KEY) ?? "" }]); } catch { return memorySeen; } };
let memoryContentSeen = "";
const readContentSeen = () => { try { return latestSeenSignal(memoryContentSeen, [{ signalAt: window.localStorage.getItem(CONTENT_SEEN_KEY) ?? "" }]); } catch { return memoryContentSeen; } };
const permissionSnapshot = () => (typeof Notification === "undefined" ? "unsupported" : Notification.permission);

/** Several bells can be mounted (mobile bar + page header); notify once per signal. */
const notified = new Set<string>();
function levels(t: Dictionary, s: FeedSignal) {
  const target = s.takeProfit !== null ? `TP ${formatPrice(s.takeProfit)}` : t.bell.trailExit;
  return t.bell.levels(formatPrice(s.entry), target, formatPrice(s.stop));
}
function notify(fresh: FeedSignal[], t: Dictionary, locale: Locale) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const groups = new Map<string, FeedSignal[]>();
  for (const s of fresh.filter(s => canNotifyNew(s))) {
    const key = `${s.engine}|${s.signalAt}`;
    const list = groups.get(key) ?? [];
    list.push(s);
    groups.set(key, list);
  }
  for (const list of groups.values()) {
    if (list.every(s => notified.has(s.id))) continue;
    list.forEach(s => notified.add(s.id));
    const tag = list.map(s => s.id).sort().join(",");
    const cat = isGoldEngine(list[0].engine) ? "Gold XAU" : "Crypto";
    try {
      if (list.length === 1) {
        const s = list[0];
        const status = s.status === "PENDING"
          ? pendingText(locale, { side: s.side, entry: s.entry, stop: s.stop, validUntil: s.validUntil })
          : t.bell.filled;
        const alert = new Notification(`${s.side} ${s.symbol} · ${cat}${s.status === "OPEN" ? ` · ${t.bell.active}` : ""}`, {
          body: `${levels(t, s)} · ${t.bell.riskSize(sizeText(locale, s))}\n${status}`,
          icon: "/icon.svg", tag,
        });
        alert.onclick = () => { window.focus(); window.location.assign(`/signals/${s.id}`); alert.close(); };
      } else {
        const alert = new Notification(t.bell.group(list.length, cat), {
          body: list.map(s => t.bell.notifyRow(
            s.side,
            s.symbol.replace(/USDT$/, ""),
            s.status === "OPEN" ? t.bell.active : t.bell.waiting,
            formatPrice(s.entry),
            formatPrice(s.stop),
          )).join("\n"),
          icon: "/icon.svg", tag,
        });
        alert.onclick = () => { window.focus(); window.location.assign("/signals"); alert.close(); };
      }
    } catch { /* some browsers only allow notifications from a service worker */ }
  }
}

export default function SignalBell() {
  const { t, locale } = useI18n();
  const onNew = useCallback((fresh: FeedSignal[]) => notify(fresh, t, locale), [t, locale]);
  const feed = useSignalFeed(30_000, onNew);
  const seen = useSyncExternalStore(subscribe, readSeen, () => "");
  const posts = useContentAlerts();
  const contentSeen = useSyncExternalStore(subscribe, readContentSeen, () => "");
  const permission = useSyncExternalStore(subscribe, permissionSnapshot, () => "unsupported");
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const live = feed.items.filter(s => s.source === "live");
  const unread = live.filter(s => isUnreadSignal(s, seen)).length + feed.teasers.filter(s => isUnreadSignal(s, seen)).length
    + posts.filter(p => isUnreadSignal({ signalAt: p.at }, contentSeen)).length;
  type Entry = { kind: "signal"; at: string; s: FeedSignal } | { kind: "teaser"; at: string; s: SignalTeaser } | { kind: "post"; at: string; p: ContentAlert };
  const entries: Entry[] = [
    ...live.map(s => ({ kind: "signal" as const, at: s.signalAt, s })),
    ...feed.teasers.map(s => ({ kind: "teaser" as const, at: s.signalAt, s })),
    ...posts.map(p => ({ kind: "post" as const, at: p.at, p })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 25);

  const markRead = useCallback(() => {
    memorySeen = latestSeenSignal(readSeen(), [...feed.items.filter(s => s.source === "live"), ...feed.teasers]);
    try { window.localStorage.setItem(SEEN_KEY, memorySeen); } catch {}
    memoryContentSeen = latestSeenSignal(readContentSeen(), posts.map(p => ({ signalAt: p.at })));
    try { window.localStorage.setItem(CONTENT_SEEN_KEY, memoryContentSeen); } catch {}
    window.dispatchEvent(new Event(SEEN_EVENT));
  }, [feed.items, feed.teasers, posts]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  async function enableAlerts() {
    if (typeof Notification === "undefined") return;
    await Notification.requestPermission();
    window.dispatchEvent(new Event(SEEN_EVENT));
  }

  return <div ref={box} className="relative">
    <button type="button" onClick={() => { if (!open) markRead(); setOpen(!open); }} aria-expanded={open} aria-haspopup="dialog"
      aria-label={unread ? t.bell.unread(unread) : t.bell.label}
      className="relative rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] transition hover:text-[var(--ha-ink)] focus-visible:outline-2 focus-visible:outline-[var(--ha-cyan)]">
      {unread ? <BellRing size={16} className="text-[var(--ha-cyan)]"/> : <Bell size={16}/>}
      {unread > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-[18px] rounded-full bg-[var(--ha-cyan)] px-1 text-center text-[10px] font-bold leading-[18px] text-[#03121c]">{unread > 99 ? "99+" : unread}</span>}
    </button>

    {open && <div role="dialog" aria-label={t.bell.label}
      /* Below lg the panel is pinned to the top bar (its backdrop blur makes it the containing block), so it never runs off the left edge. */
      className="fixed right-3 top-[60px] z-50 w-[min(calc(100vw-24px),380px)] overflow-hidden rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] lg:absolute lg:right-0 lg:top-full lg:mt-2 shadow-[0_30px_80px_-20px_rgba(0,0,0,.85)]">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--ha-line)] px-4 py-2">
        <span className="text-[12px] font-bold tracking-[.14em] text-[var(--ha-ink)]">{t.bell.title}</span>
        <button type="button" onClick={markRead} title={t.bell.markRead} aria-label={t.bell.markRead} className="relative inline-flex items-center gap-1.5 rounded p-1.5 text-[11px]! font-semibold! text-[var(--ha-muted)] hover:text-[var(--ha-cyan)]"><Check size={16}/>{t.bell.markRead}{unread > 0 && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[var(--ha-bear)]" aria-hidden="true"/>}</button>
      </div>
      {permission === "default" && <button type="button" onClick={enableAlerts}
        className="flex w-full items-center gap-2 border-b border-[var(--ha-line)] bg-[var(--ha-cyan-soft)] px-4 py-2.5 text-left text-[12px]! font-semibold! text-[var(--ha-cyan)]">
        <BellRing size={14}/> {t.bell.enable}
      </button>}
      <div className="max-h-[min(420px,60dvh)] overflow-y-auto">
        {feed.error && <p className="px-4 py-6 text-center text-[12px] text-[var(--ha-muted)]">{feedErrorText(locale, feed.error)}</p>}
        {!feed.error && !entries.length && <p className="px-4 py-6 text-center text-[12px] text-[var(--ha-muted)]">{feed.loading ? t.bell.loading : t.bell.empty}</p>}
        {entries.map(entry => {
          if (entry.kind === "post") {
            const p = entry.p;
            const isNew = isUnreadSignal({ signalAt: p.at }, contentSeen);
            const Icon = p.kind === "news" ? Newspaper : Telescope;
            return <Link key={p.kind + p.id} href={contentHref(p)} onClick={() => { markRead(); setOpen(false); }}
              className="block border-b border-[var(--ha-line)] px-4 py-3 transition last:border-b-0 hover:bg-[var(--ha-raised)]">
              <div className="flex items-center justify-between gap-2">
                <span className={"inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider " +
                  (isNew ? "border-[var(--ha-cyan)] text-[var(--ha-cyan)]" : "border-[var(--ha-line-strong)] text-[var(--ha-faint)]")}><Icon size={11}/>{p.kind === "news" ? t.nav.news : t.nav.outlook}</span>
                <span className="flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]">{isNew && <span className="h-2 w-2 rounded-full bg-[var(--ha-bear)]" aria-hidden="true"/>}{timeAgo(p.at, locale)}</span>
              </div>
              <div className="mt-1.5 line-clamp-2 break-words text-[13px] font-semibold text-[var(--ha-ink)]">{p.title}</div>
            </Link>;
          }
          if (entry.kind === "teaser") {
            const s = entry.s;
            const isNew = isUnreadSignal(s, seen);
            const pair = s.symbol ? (isGoldEngine(s.engine) ? "XAU" : s.symbol.replace(/USDT$/, "")) : "";
            return <Link key={"t" + s.id} href={s.symbol ? `/signals/${s.id}` : `/billing?tier=${s.tier}`} onClick={() => { markRead(); setOpen(false); }}
              className="block border-b border-[var(--ha-line)] px-4 py-3 transition last:border-b-0 hover:bg-[var(--ha-raised)]">
              <div className="flex items-center justify-between gap-2">
                <TierBadge tier={s.tier} label/>
                <span className="flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]">{isNew && <span className="h-2 w-2 rounded-full bg-[var(--ha-bear)]" aria-hidden="true"/>}{timeAgo(s.signalAt, locale)}</span>
              </div>
              {pair ? <div className="mt-1.5 text-[13px]"><b className={s.side === "SHORT" ? "text-[var(--ha-bear)]" : "text-[var(--ha-bull)]"}>{s.side}</b> <b>{pair}</b></div> : null}
              <div className="mt-1.5 flex items-center gap-1.5 text-[12px] text-[var(--ha-faint)]"><Lock size={12}/>{s.rr != null ? t.tiers.previewRr(String(s.rr)) : t.tiers.locked}</div>
            </Link>;
          }
          const s = entry.s;
          const isNew = isUnreadSignal(s, seen);
          return <Link key={s.id} href={`/signals/${s.id}`} onClick={() => { markRead(); setOpen(false); }}
            className="block border-b border-[var(--ha-line)] px-4 py-3 transition last:border-b-0 hover:bg-[var(--ha-raised)]">
            <div className="flex items-center justify-between gap-2">
              <span className={"rounded border px-1.5 py-0.5 text-[10px] font-bold tracking-wider " +
                (isNew ? "border-[var(--ha-cyan)] text-[var(--ha-cyan)]" : "border-[var(--ha-line-strong)] text-[var(--ha-faint)]")}>{s.status === "PENDING" ? (canNotifyNew(s) ? t.bell.waitingEntry : t.bell.timePassed) : s.status === "OPEN" ? t.bell.running : s.status === "EXPIRED" ? t.bell.cancelled : s.status === "WIN" ? t.bell.profit : s.status === "LOSS" ? t.bell.loss : s.status === "TIMEOUT" ? t.bell.done : s.status}</span>
              <span className="flex items-center gap-1.5 text-[11px] text-[var(--ha-faint)]">{isNew && <span className="h-2 w-2 rounded-full bg-[var(--ha-bear)]" aria-hidden="true"/>}{timeAgo(s.signalAt, locale)}</span>
            </div>
            <div className="mt-1.5 text-[13px]">
              <b className={s.side === "LONG" ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]"}>{s.side}</b>
              <b className="ml-1.5 text-[var(--ha-ink)]">{s.symbol}</b>
              <span className="ml-1.5 text-[var(--ha-faint)]">{s.timeframe}</span>
            </div>
            <div className="mt-0.5 text-[11px] tabular-nums text-[var(--ha-muted)]">
              {levels(t, s)} <span className="text-[var(--ha-faint)]">({stopDistancePct(s).toFixed(2)}%)</span>
            </div>
            {s.status === "PENDING" && canNotifyNew(s) && <div className="mt-0.5 text-[11px] font-semibold text-[var(--ha-warn)]">{pendingText(locale, { side: s.side, entry: s.entry, stop: s.stop, validUntil: s.validUntil })}</div>}
            {s.status === "OPEN" && <div className="mt-0.5 text-[11px] font-semibold text-[var(--ha-cyan)]">{t.bell.runningLine}</div>}
            {s.status === "EXPIRED" && <div className="mt-0.5 text-[11px] text-[var(--ha-faint)]">{cancelText(locale, s.cancelReason)}</div>}
          </Link>;
        })}
      </div>
      <Link href="/signals" onClick={() => { markRead(); setOpen(false); }}
        className="block border-t border-[var(--ha-line)] px-4 py-3 text-center text-[12px] font-semibold text-[var(--ha-cyan)] hover:bg-[var(--ha-raised)]">
        {t.bell.viewAll}
      </Link>
    </div>}
  </div>;
}
