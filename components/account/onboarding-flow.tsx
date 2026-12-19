"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, BellRing, Check, Loader2, ShieldCheck, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { afterOnboardingPath, onboardingFinishKey } from "@/lib/account/prefs";
import { claimStoredReferral, claimTrial } from "@/lib/billing/claim-client";
import { DEFAULT_DISCIPLINE_RULES, DISCIPLINE_RULES_STORAGE_KEY } from "@/lib/trading/v2/discipline-rules";
import { telegramAlertsEnabled } from "@/lib/telegram/enabled";
import { AuthShell } from "@/components/auth/auth-shell";
import PushToggle from "@/components/account/push-toggle";
import { useI18n } from "@/components/i18n/provider";

type Markets = "crypto" | "forex" | "both";
type Experience = "new" | "intermediate" | "experienced";

function Choice<T extends string>({ value, current, onPick, title, hint }: {
  value: T; current: T | null; onPick: (v: T) => void; title: string; hint: string;
}) {
  const on = current === value;
  return <button type="button" aria-pressed={on} onClick={() => onPick(value)}
    className={"flex w-full min-w-0 items-start gap-3 rounded-xl border p-4 text-left transition " +
      (on ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] bg-[var(--ha-surface)] hover:border-[var(--ha-line-strong)]")}>
    <span className={"mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border " + (on ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan)] text-[#03121c]" : "border-[var(--ha-line-strong)]")}>
      {on && <Check size={12} strokeWidth={3}/>}
    </span>
    <span className="min-w-0 flex-1">
      <span className="block break-words text-[14px] font-semibold">{title}</span>
      <span className="mt-0.5 block break-words text-[12px] leading-5 text-[var(--ha-muted)]">{hint}</span>
    </span>
  </button>;
}

export default function OnboardingFlow({ userId, name }: { userId: string; name: string | null }) {
  const { t } = useI18n();
  const o = t.onboarding;
  const telegramOn = telegramAlertsEnabled();
  const bot = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "");
  const [step, setStep] = useState(0);
  const [markets, setMarkets] = useState<Markets | null>(null);
  const [experience, setExperience] = useState<Experience | null>(null);
  const [risk, setRisk] = useState<number>(1);
  const [alerts, setAlerts] = useState<NotificationPermission | "unsupported">(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function enableAlerts() {
    if (typeof Notification === "undefined") return;
    setAlerts(await Notification.requestPermission());
  }

  async function connectTelegram() {
    const { data, error: linkError } = await createClient().rpc("ha_telegram_link_code");
    if (linkError || typeof data !== "string" || !bot) { setError(o.saveFailed); return; }
    window.open(`https://t.me/${bot}?start=${data}`, "_blank", "noopener,noreferrer");
  }

  async function finish() {
    setSaving(true); setError("");
    const dest = afterOnboardingPath(experience, markets);
    try {
      window.localStorage.setItem(DISCIPLINE_RULES_STORAGE_KEY, JSON.stringify({ ...DEFAULT_DISCIPLINE_RULES, maxRiskPercent: risk }));
    } catch { /* private mode: rules stay at defaults */ }
    // Trial first, then the referral, so a running trial can be extended.
    // The database also accepts the referral before the trial exists.
    await claimTrial();
    await claimStoredReferral();
    const db = createClient();
    const { error } = await db.from("profiles").update({
      onboarding: { markets, experience, riskPercent: risk, alerts },
      onboarded_at: new Date().toISOString(),
    }).eq("id", userId);
    if (error) { setSaving(false); setError(o.saveFailed); return; }
    window.location.assign(dest);
  }

  const steps = o.steps;
  const canNext = step === 0 ? Boolean(markets && experience) : true;
  const first = name?.split(" ")[0];
  const dest = afterOnboardingPath(experience, markets);
  const finishLabel = o[onboardingFinishKey(dest)];

  return <AuthShell roomy title={first ? o.hello(first) : o.welcome}
    subtitle={<>{o.subtitle} {o.trialNote}</>}>
    <ol className="mb-5 flex items-center justify-center gap-2" aria-label={o.progress}>
      {steps.map((s, i) => <li key={s} className="flex items-center gap-2">
        <span className={"flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold " +
          (i < step ? "bg-[var(--ha-bull)] text-[#03121c]" : i === step ? "bg-[var(--ha-cyan)] text-[#03121c]" : "border border-[var(--ha-line-strong)] text-[var(--ha-faint)]")}>
          {i < step ? <Check size={12} strokeWidth={3}/> : i + 1}</span>
        <span className={"text-[12px] " + (i === step ? "font-semibold text-[var(--ha-ink)]" : "text-[var(--ha-faint)]")}>{s}</span>
        {i < steps.length - 1 && <span className="mx-1 h-px w-6 bg-[var(--ha-line-strong)]"/>}
      </li>)}
    </ol>

    <div className="ha-panel p-5">
      {step === 0 && <div className="space-y-5">
        <div>
          <h2 className="mb-2.5 flex items-center gap-2 text-[13px] font-bold"><Target size={15} className="text-[var(--ha-cyan)]"/> {o.marketsTitle}</h2>
          <div className="grid gap-2">
            <Choice value="crypto" current={markets} onPick={setMarkets} title={o.crypto} hint={o.cryptoHint}/>
            <Choice value="forex" current={markets} onPick={setMarkets} title={o.forex} hint={o.forexHint}/>
            <Choice value="both" current={markets} onPick={setMarkets} title={o.both} hint={o.bothHint}/>
          </div>
        </div>
        <div>
          <h2 className="mb-2.5 text-[13px] font-bold">{o.experience}</h2>
          <div className="@container">
            <div className="grid grid-cols-1 gap-2 @min-[40rem]:grid-cols-3">
              <Choice value="new" current={experience} onPick={setExperience} title={o.new} hint={o.newHint}/>
              <Choice value="intermediate" current={experience} onPick={setExperience} title={o.mid} hint={o.midHint}/>
              <Choice value="experienced" current={experience} onPick={setExperience} title={o.experienced} hint={o.experiencedHint}/>
            </div>
          </div>
        </div>
      </div>}

      {step === 1 && <div>
        <h2 className="mb-1 flex items-center gap-2 text-[13px] font-bold"><ShieldCheck size={15} className="text-[var(--ha-cyan)]"/> {o.riskTitle}</h2>
        <p className="mb-4 text-[12px] leading-5 text-[var(--ha-muted)]">{o.riskBody}</p>
        <div className="grid grid-cols-3 gap-2">
          {[0.5, 1, 2].map(v => <button key={v} type="button" aria-pressed={risk === v} onClick={() => setRisk(v)}
            className={"min-w-0 rounded-xl border p-4 text-center transition " + (risk === v ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] hover:border-[var(--ha-line-strong)]")}>
            <div className="text-[22px] font-bold tabular-nums">{v}%</div>
            <div className="mt-1 break-words text-[11px] text-[var(--ha-muted)]">{v === 0.5 ? o.conservative : v === 1 ? o.standard : o.aggressive}</div>
          </button>)}
        </div>
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">{o.riskLater}</p>
      </div>}

      {step === 2 && <div>
        <h2 className="mb-1 flex items-center gap-2 text-[13px] font-bold"><BellRing size={15} className="text-[var(--ha-cyan)]"/> {o.alertTitle}</h2>
        <p className="mb-2 text-[12px] leading-5 text-[var(--ha-muted)]">{o.alertBody}</p>
        <p className="mb-4 text-[12px] leading-5 text-[var(--ha-ink)]">{o.alertValue}</p>
        {alerts === "granted"
          ? <p className="flex items-center gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-3 py-2.5 text-[13px] text-[var(--ha-bull)]"><Check size={15}/> {o.alertOn}</p>
          : alerts === "unsupported"
            ? <p className="text-[12px] text-[var(--ha-muted)]">{o.alertUnsupported}</p>
            : <button type="button" onClick={enableAlerts} className="ha-btn-ghost w-full justify-center py-3"><BellRing size={15}/> {o.enable}</button>}
        {alerts === "denied" && <p className="mt-2 text-[11px] text-[var(--ha-warn)]">{o.alertDenied}</p>}
        <div className="mt-4"><PushToggle/></div>
        {telegramOn && bot && <button type="button" onClick={() => void connectTelegram()} className="ha-btn-ghost mt-3 w-full justify-center py-3">{o.connectTelegram}</button>}
        {telegramOn && <p className="mt-2 text-[12px] leading-5 text-[var(--ha-muted)]">{o.alertTelegram}</p>}
        <div className="mt-5 rounded-lg border border-[var(--ha-line)] p-3 text-[11px] leading-5 text-[var(--ha-muted)]">
          {o.legal} <a href="/risk-disclosure" className="text-[var(--ha-cyan)] underline">{o.riskLink}</a>.
        </div>
      </div>}

      {error && <p role="alert" className="mt-4 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      <div className="mt-6 flex items-center justify-between gap-3">
        {step > 0 ? <button type="button" onClick={() => setStep(step - 1)} className="ha-btn-ghost"><ArrowLeft size={15}/> {o.back}</button> : <span/>}
        {step < 2
          ? <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="ha-btn-primary disabled:opacity-40">{o.next} <ArrowRight size={15}/></button>
          : <button type="button" disabled={saving} onClick={finish} className="ha-btn-primary disabled:opacity-60">
              {saving ? <Loader2 size={15} className="animate-spin"/> : null} {finishLabel} <ArrowRight size={15}/></button>}
      </div>
    </div>
  </AuthShell>;
}
