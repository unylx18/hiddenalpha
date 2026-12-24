"use client";

import { useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";
import { mergeContentAlerts, type ContentAlert } from "@/lib/content-alerts";

/* One shared poller, kept outside the component so a remount does not refetch. */
const EMPTY: ContentAlert[] = [];
const INTERVAL_MS = 120_000;
const listeners = new Set<() => void>();
let items = EMPTY;
let loadedAt = 0;
let inFlight = false;
let timer: number | undefined;

async function load() {
  if (inFlight) return;
  inFlight = true;
  try {
    const db = createClient();
    // RLS decides what this member may read (Outlook needs a plan, VVIP posts need VVIP).
    const latest = (table: "ha_news" | "ha_outlooks") => db.from(table).select("id,title,published_at")
      .eq("published", true).order("published_at", { ascending: false }).limit(10);
    const [news, outlooks] = await Promise.all([latest("ha_news"), latest("ha_outlooks")]);
    // Keep the last good list when a request fails; signals in the bell do not depend on this.
    if (news.error || outlooks.error) return;
    items = mergeContentAlerts(news.data ?? [], outlooks.data ?? []);
    loadedAt = Date.now();
    listeners.forEach(cb => cb());
  } catch { /* offline: try again on the next tick */ } finally { inFlight = false; }
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  if (Date.now() - loadedAt > INTERVAL_MS) void load();
  timer ??= window.setInterval(() => { if (document.visibilityState !== "hidden") void load(); }, INTERVAL_MS);
  return () => {
    listeners.delete(cb);
    if (!listeners.size) { window.clearInterval(timer); timer = undefined; }
  };
}

export const useContentAlerts = () => useSyncExternalStore(subscribe, () => items, () => EMPTY);
