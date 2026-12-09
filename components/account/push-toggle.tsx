"use client";

import { useEffect, useState } from "react";
import { BellRing, Loader2, Smartphone } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import { useAccount } from "./account-context";
import { createClient } from "@/lib/supabase/client";
import { disablePush, enablePush, pushState, setPushPref, type PushPref, type PushState } from "@/lib/push/client";

/** Turn phone notifications on/off for this device. `admin` also explains payment alerts. */
export default function PushToggle({ compact = false, admin = false }: { compact?: boolean; admin?: boolean }) {
  const { t, locale } = useI18n();
  const p = t.push;
  const account = useAccount();
  const [state, setState] = useState<PushState | "loading">("loading");
  const [pref, setPref] = useState<PushPref>("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { let alive = true; void pushState().then(s => { if (alive) setState(s); }); return () => { alive = false; }; }, []);

  async function on() {
    setBusy(true); setError("");
    try {
      let uid = account?.userId;
      if (!uid) uid = (await createClient().auth.getUser()).data.user?.id;
      if (!uid) throw new Error("no user");
      setState(await enablePush(uid, pref));
    } catch { setError(p.failed); }
    setBusy(false);
  }
  async function off() { setBusy(true); try { await disablePush(); setState("off"); } catch { setError(p.failed); } setBusy(false); }

  if (state === "loading") return null;
  if (compact && (state === "on" || state === "unsupported" || state === "not-configured")) return null;

  const note = state === "denied" ? p.denied : state === "unsupported" ? p.unsupported : state === "ios-install" ? p.iosHint : state === "not-configured" ? p.notConfigured : null;
  return <section className={"ha-panel flex flex-wrap items-center gap-3 " + (compact ? "px-4 py-3" : "p-5")}>
    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]">{state === "ios-install" ? <Smartphone size={17}/> : <BellRing size={17}/>}</span>
    <div className="min-w-0 flex-1">
      <h2 className="text-[14px] font-bold">{state === "on" ? p.enabled : p.title}</h2>
      <p className="text-[12px] leading-5 text-[var(--ha-muted)]">{note ?? (admin ? (locale === "id" ? "Admin juga dapat notifikasi saat ada pembayaran baru." : "Admins also get a notification for every new payment.") + " " : "") + (note ? "" : p.body)}</p>
      {error && <p role="alert" className="text-[12px] text-[var(--ha-bear)]">{error}</p>}
    </div>
    {(state === "on" || state === "off") && !compact && <label className="flex items-center gap-2 text-[12px] text-[var(--ha-muted)]">{p.pref}
      <select value={pref} onChange={e => { const v = e.target.value as PushPref; setPref(v); if (state === "on") void setPushPref(v); }} className="ha-input py-1 text-[12px]">
        {(["all", "vvip", "none"] as const).map(k => <option key={k} value={k}>{p.prefs[k]}</option>)}
      </select></label>}
    {state === "off" && <button type="button" onClick={on} disabled={busy} className="ha-btn-primary px-4 py-2 text-[13px]">{busy && <Loader2 size={14} className="animate-spin"/>}{p.enable}</button>}
    {state === "on" && !compact && <button type="button" onClick={off} disabled={busy} className="ha-btn-ghost px-3 py-2 text-[12px]">{p.disable}</button>}
  </section>;
}
