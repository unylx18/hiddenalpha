"use client";

import { useState } from "react";
import { Check, Copy, Download, Gift, Languages, Loader2, Send, Trash2, UserRound } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { useI18n } from "@/components/i18n/provider";

const input = "w-full rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3.5 py-2.5 text-[14px] text-[var(--ha-ink)] outline-none focus:border-[var(--ha-cyan)]";

function Card({ icon: Icon, title, children }: { icon: typeof Gift; title: string; children: React.ReactNode }) {
  return <section className="ha-panel p-5">
    <h2 className="mb-3 flex items-center gap-2 text-[14px] font-bold"><Icon size={16} className="text-[var(--ha-cyan)]"/>{title}</h2>
    {children}
  </section>;
}

export default function AccountSettings(props: {
  userId: string; displayName: string; referralCode: string | null; referralCount: number; referralRewarded: number;
  telegram: { username: string | null; linkedAt: string } | null;   telegramBot: string | null; origin: string;
}) {
  const { t, profileSynced } = useI18n();
  const a = t.account;
  const [name, setName] = useState(props.displayName);
  const [nameState, setNameState] = useState<"" | "saving" | "saved" | "error">("");
  const [copied, setCopied] = useState(false);
  const [tg, setTg] = useState(props.telegram);
  const [tgBusy, setTgBusy] = useState(false);
  const [tgError, setTgError] = useState("");
  const [exporting, setExporting] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  const referralLink = props.referralCode ? `${props.origin}/signup?ref=${props.referralCode}` : "";

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setNameState("saving");
    const { error } = await createClient().from("profiles").update({ display_name: name.trim().slice(0, 80) || null }).eq("id", props.userId);
    setNameState(error ? "error" : "saved");
  }

  async function copyReferral() {
    try { await navigator.clipboard.writeText(referralLink); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* ignore */ }
  }

  async function connectTelegram() {
    if (!props.telegramBot) return;
    setTgBusy(true); setTgError("");
    const { data, error } = await createClient().rpc("ha_telegram_link_code");
    setTgBusy(false);
    if (error || typeof data !== "string") { setTgError(a.linkFailed); return; }
    window.open(`https://t.me/${props.telegramBot}?start=${data}`, "_blank", "noopener");
  }

  async function refreshTelegram() {
    const { data } = await createClient().from("telegram_links").select("username,linked_at").eq("user_id", props.userId).maybeSingle();
    setTg(data ? { username: data.username, linkedAt: data.linked_at } : null);
  }

  async function disconnectTelegram() {
    setTgBusy(true);
    await createClient().from("telegram_links").delete().eq("user_id", props.userId);
    setTgBusy(false); setTg(null);
  }

  async function exportData() {
    setExporting(true);
    const db = createClient();
    const [profile, subscription, payments, referrals, telegram, watchlist, alertPrefs, follows] = await Promise.all([
      db.from("profiles").select("*").eq("id", props.userId).maybeSingle(),
      db.from("subscriptions").select("*").eq("user_id", props.userId).maybeSingle(),
      db.from("payments").select("plan,amount,currency,status,paid_at,payment_method,created_at"),
      db.from("referrals").select("created_at,rewarded_at"),
      db.from("telegram_links").select("username,linked_at").eq("user_id", props.userId).maybeSingle(),
      db.from("ha_watchlist").select("symbol,created_at"),
      db.from("ha_alert_prefs").select("move_pct,funding_on,market_on,updated_at").maybeSingle(),
      db.from("signal_follows").select("signal_id,followed_at"),
    ]);
    const local: Record<string, unknown> = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key?.startsWith("hiddenalpha:")) continue;
        const raw = localStorage.getItem(key);
        try { local[key] = JSON.parse(raw ?? "null"); } catch { local[key] = raw; }
      }
    } catch { /* storage unavailable */ }
    const blob = new Blob([JSON.stringify({
      exportedAt: new Date().toISOString(),
      account: { profile: profile.data, subscription: subscription.data, payments: payments.data, referrals: referrals.data, telegram: telegram.data,
        watchlist: watchlist.data, alertPrefs: alertPrefs.data, followedSignals: follows.data },
      thisBrowser: local,
    }, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `hidden-alpha-data-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setExporting(false);
  }

  async function deleteAccount() {
    if (confirm !== a.deleteWord) return;
    setDeleting(true); setDeleteError("");
    const db = createClient();
    const { error } = await db.rpc("ha_delete_my_account");
    if (error) { setDeleting(false); setDeleteError(a.deleteFailed); return; }
    try { Object.keys(localStorage).filter(k => k.startsWith("hiddenalpha:")).forEach(k => localStorage.removeItem(k)); } catch { /* ignore */ }
    await db.auth.signOut();
    window.location.replace("/?deleted=1");
  }

  return <div className="grid gap-5 md:grid-cols-2">
    <Card icon={Languages} title={t.language.title}>
      <p className="mb-3 text-[13px] leading-6 text-[var(--ha-muted)]">{t.language.help}</p>
      <LanguageSwitcher/>
      {profileSynced === true && <p className="mt-3 text-[12px] text-[var(--ha-bull)]">{t.language.saved}</p>}
      {profileSynced === false && <p className="mt-3 text-[12px] text-[var(--ha-warn)]">{t.language.deviceOnly}</p>}
    </Card>

    <Card icon={UserRound} title={a.profile}>
      <form onSubmit={saveName} className="space-y-3">
        <label className="block">
          <span className="mb-1.5 block text-[12px] font-semibold text-[var(--ha-muted)]">{a.name}</span>
          <input className={input} value={name} maxLength={80} onChange={e => { setName(e.target.value); setNameState(""); }}/>
        </label>
        <button className="ha-btn-ghost" disabled={nameState === "saving"}>
          {nameState === "saving" ? <Loader2 size={14} className="animate-spin"/> : nameState === "saved" ? <Check size={14}/> : null}
          {nameState === "saved" ? a.saved : a.save}
        </button>
        {nameState === "error" && <p className="text-[12px] text-[var(--ha-bear)]">{a.saveFailed}</p>}
      </form>
    </Card>

    <Card icon={Send} title={a.telegram}>
      {!props.telegramBot ? <p className="text-[13px] leading-6 text-[var(--ha-muted)]">{a.telegramOff}</p>
        : tg ? <div className="space-y-3">
          <p className="flex items-center gap-2 text-[13px] text-[var(--ha-bull)]"><Check size={15}/> {a.telegramConnected(tg.username ?? "")}</p>
          <p className="text-[12px] text-[var(--ha-muted)]">{a.telegramActive}</p>
          <button onClick={disconnectTelegram} disabled={tgBusy} className="ha-btn-ghost">{a.disconnect}</button>
        </div>
        : <div className="space-y-3">
          <p className="text-[13px] leading-6 text-[var(--ha-muted)]">{a.telegramBody}</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={connectTelegram} disabled={tgBusy} className="ha-btn-primary">
              {tgBusy ? <Loader2 size={14} className="animate-spin"/> : <Send size={14}/>} {a.connect}</button>
            <button onClick={refreshTelegram} className="ha-btn-ghost">{a.alreadyStarted}</button>
          </div>
          <p className="text-[11px] text-[var(--ha-faint)]">{a.telegramHint}</p>
          {tgError && <p className="text-[12px] text-[var(--ha-bear)]">{tgError}</p>}
        </div>}
    </Card>

    <Card icon={Gift} title={a.referralTitle}>
      {props.referralCode ? <div className="space-y-3">
        <p className="text-[13px] leading-6 text-[var(--ha-muted)]">{a.referralBody} <b className="text-[var(--ha-ink)]">{a.referralTrial}</b> {a.referralRest} <b className="text-[var(--ha-ink)]">{a.referralReward}</b>.</p>
        <div className="flex gap-2">
          <input readOnly value={referralLink} className={input + " font-mono text-[12px]"} onFocus={e => e.currentTarget.select()}/>
          <button onClick={copyReferral} className="ha-btn-ghost shrink-0" aria-label={a.copyLink}>{copied ? <Check size={15}/> : <Copy size={15}/>}</button>
        </div>
        <p className="text-[12px] text-[var(--ha-faint)]">{a.referralStats(props.referralCount, props.referralRewarded)}</p>
      </div> : <p className="text-[13px] text-[var(--ha-muted)]">{a.referralPending}</p>}
    </Card>

    <Card icon={Download} title={a.dataTitle}>
      <p className="mb-3 text-[13px] leading-6 text-[var(--ha-muted)]">{a.dataBody}</p>
      <button onClick={exportData} disabled={exporting} className="ha-btn-ghost">
        {exporting ? <Loader2 size={14} className="animate-spin"/> : <Download size={14}/>} {a.export}</button>
    </Card>

    <section className="ha-panel border-[var(--ha-bear-line)] p-5 md:col-span-2">
      <h2 className="mb-2 flex items-center gap-2 text-[14px] font-bold text-[var(--ha-bear)]"><Trash2 size={16}/> {a.deleteTitle}</h2>
      <p className="mb-3 text-[13px] leading-6 text-[var(--ha-muted)]">{a.deleteBody}</p>
      <div className="flex flex-wrap items-center gap-2">
        <input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder={a.deletePlaceholder} className={input + " max-w-[220px]"} aria-label={a.deleteConfirmLabel}/>
        <button onClick={deleteAccount} disabled={confirm !== a.deleteWord || deleting}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--ha-bear)] px-4 py-2.5 text-[13px] font-bold text-white disabled:opacity-40">
          {deleting && <Loader2 size={14} className="animate-spin"/>} {a.deleteButton}</button>
      </div>
      {deleteError && <p className="mt-2 text-[12px] text-[var(--ha-bear)]">{deleteError}</p>}
    </section>
  </div>;
}
