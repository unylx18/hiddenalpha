"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import { useAccount } from "@/components/account/account-context";
import { mergeGuideDone, type GuideSlug } from "@/lib/guide/chapters";
import { createClient } from "@/lib/supabase/client";

const EVENT = "ha:guide";
const memory = new Map<string, string>();
const keyFor = (userId: string) => `hiddenalpha:guide:${userId}`;

function read(key: string): string {
  try { return window.localStorage.getItem(key) ?? memory.get(key) ?? "[]"; } catch { return memory.get(key) ?? "[]"; }
}
function decode(raw: string): string[] {
  try { const v: unknown = JSON.parse(raw); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; } catch { return []; }
}
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", cb); };
}

/** Saves run one after another, so two quick taps cannot overwrite each other. */
let queue: Promise<void> = Promise.resolve();
function saveToAccount(userId: string, done: readonly GuideSlug[]) {
  queue = queue.then(async () => {
    const db = createClient();
    const { data, error } = await db.from("profiles").select("onboarding").eq("id", userId).maybeSingle();
    if (error || !data) return;
    const current = data.onboarding && typeof data.onboarding === "object" ? data.onboarding as Record<string, unknown> : {};
    const saved = Array.isArray(current.guide) ? current.guide as string[] : [];
    await db.from("profiles").update({ onboarding: { ...current, guide: mergeGuideDone(saved, done) } }).eq("id", userId);
  }).catch(() => undefined);
}

/** Finished guide chapters: kept in the account and mirrored in this browser. */
export function useGuideProgress() {
  const account = useAccount();
  const userId = account?.userId ?? "";
  const fromAccount = account?.onboarding.guide;
  const raw = useSyncExternalStore(subscribe, () => read(keyFor(userId)), () => "[]");
  const done = useMemo(() => mergeGuideDone(fromAccount ?? [], decode(raw)), [fromAccount, raw]);
  const markDone = useCallback((slug: GuideSlug) => {
    if (!userId || done.includes(slug)) return;
    const next = mergeGuideDone(done, [slug]), text = JSON.stringify(next);
    memory.set(keyFor(userId), text);
    try { window.localStorage.setItem(keyFor(userId), text); } catch { /* private mode: memory only */ }
    window.dispatchEvent(new Event(EVENT));
    saveToAccount(userId, next);
  }, [done, userId]);
  return { done, markDone };
}
