"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, BellRing, Check, Loader2, ShieldCheck, Target } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DEFAULT_DISCIPLINE_RULES, DISCIPLINE_RULES_STORAGE_KEY } from "@/lib/trading/v2/discipline-rules";
import { AuthShell } from "@/components/auth/auth-shell";

type Markets = "crypto" | "forex" | "both";
type Experience = "new" | "intermediate" | "experienced";

function Choice<T extends string>({ value, current, onPick, title, hint }: {
  value: T; current: T | null; onPick: (v: T) => void; title: string; hint: string;
}) {
  const on = current === value;
  return <button type="button" aria-pressed={on} onClick={() => onPick(value)}
    className={"flex w-full items-start gap-3 rounded-xl border p-4 text-left transition " +
      (on ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] bg-[var(--ha-surface)] hover:border-[var(--ha-line-strong)]")}>
    <span className={"mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border " + (on ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan)] text-[#03121c]" : "border-[var(--ha-line-strong)]")}>
      {on && <Check size={12} strokeWidth={3}/>}
    </span>
    <span><span className="block text-[14px] font-semibold">{title}</span><span className="mt-0.5 block text-[12px] leading-5 text-[var(--ha-muted)]">{hint}</span></span>
  </button>;
}

export default function OnboardingFlow({ userId, name, trialDaysLeft }: { userId: string; name: string | null; trialDaysLeft: number | null }) {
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

  async function finish() {
    setSaving(true); setError("");
    try {
      window.localStorage.setItem(DISCIPLINE_RULES_STORAGE_KEY, JSON.stringify({ ...DEFAULT_DISCIPLINE_RULES, maxRiskPercent: risk }));
    } catch { /* private mode: rules stay at defaults */ }
    const { error } = await createClient().from("profiles").update({
      onboarding: { markets, experience, riskPercent: risk, alerts },
      onboarded_at: new Date().toISOString(),
    }).eq("id", userId);
    if (error) { setSaving(false); setError("Could not save your setup. Please try again."); return; }
    window.location.assign("/terminal");
  }

  const steps = ["Markets", "Risk", "Alerts"];
  const canNext = step === 0 ? Boolean(markets && experience) : true;

  return <AuthShell title={name ? `Welcome, ${name.split(" ")[0]}` : "Welcome to Hidden Alpha"}
    subtitle={<>Three quick questions to set up your terminal.{trialDaysLeft ? <> Your trial runs for <b className="text-[var(--ha-ink)]">{trialDaysLeft} days</b>.</> : null}</>}>
    <ol className="mb-5 flex items-center justify-center gap-2" aria-label="Setup progress">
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
          <h2 className="mb-2.5 flex items-center gap-2 text-[13px] font-bold"><Target size={15} className="text-[var(--ha-cyan)]"/> What do you trade?</h2>
          <div className="grid gap-2">
            <Choice value="crypto" current={markets} onPick={setMarkets} title="Crypto perpetuals" hint="BTC, ETH, SOL and 9 more on Bybit. Signals cover these."/>
            <Choice value="forex" current={markets} onPick={setMarkets} title="Forex & gold" hint="XAUUSD, EURUSD, GBPUSD charts and analysis."/>
            <Choice value="both" current={markets} onPick={setMarkets} title="Both" hint="Switch between markets from the top bar."/>
          </div>
        </div>
        <div>
          <h2 className="mb-2.5 text-[13px] font-bold">Your experience</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <Choice value="new" current={experience} onPick={setExperience} title="New" hint="Under 1 year"/>
            <Choice value="intermediate" current={experience} onPick={setExperience} title="Intermediate" hint="1–3 years"/>
            <Choice value="experienced" current={experience} onPick={setExperience} title="Experienced" hint="3+ years"/>
          </div>
        </div>
      </div>}

      {step === 1 && <div>
        <h2 className="mb-1 flex items-center gap-2 text-[13px] font-bold"><ShieldCheck size={15} className="text-[var(--ha-cyan)]"/> How much will you risk per trade?</h2>
        <p className="mb-4 text-[12px] leading-5 text-[var(--ha-muted)]">The Discipline Check warns you before any plan that breaks this rule. Most professionals stay at 1% or below.</p>
        <div className="grid grid-cols-3 gap-2">
          {[0.5, 1, 2].map(v => <button key={v} type="button" aria-pressed={risk === v} onClick={() => setRisk(v)}
            className={"rounded-xl border p-4 text-center transition " + (risk === v ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] hover:border-[var(--ha-line-strong)]")}>
            <div className="text-[22px] font-bold tabular-nums">{v}%</div>
            <div className="mt-1 text-[11px] text-[var(--ha-muted)]">{v === 0.5 ? "Conservative" : v === 1 ? "Standard" : "Aggressive"}</div>
          </button>)}
        </div>
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">You can change this any time in Risk Manager → My rules.</p>
      </div>}

      {step === 2 && <div>
        <h2 className="mb-1 flex items-center gap-2 text-[13px] font-bold"><BellRing size={15} className="text-[var(--ha-cyan)]"/> Get alerted when a signal appears</h2>
        <p className="mb-4 text-[12px] leading-5 text-[var(--ha-muted)]">Desktop alerts show the pair, side, entry, take profit and stop loss while the terminal is open in a tab.</p>
        {alerts === "granted"
          ? <p className="flex items-center gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-3 py-2.5 text-[13px] text-[var(--ha-bull)]"><Check size={15}/> Alerts are on.</p>
          : alerts === "unsupported"
            ? <p className="text-[12px] text-[var(--ha-muted)]">This browser does not support desktop alerts. The bell in the terminal still shows every new signal.</p>
            : <button type="button" onClick={enableAlerts} className="ha-btn-ghost w-full justify-center py-3"><BellRing size={15}/> Enable desktop alerts</button>}
        {alerts === "denied" && <p className="mt-2 text-[11px] text-[var(--ha-warn)]">Alerts are blocked in your browser settings. You can still use the bell inside the app.</p>}
        <div className="mt-5 rounded-lg border border-[var(--ha-line)] p-3 text-[11px] leading-5 text-[var(--ha-muted)]">
          Signals are rule-based and educational, not financial advice. Every trade is your decision. Read the <a href="/risk-disclosure" className="text-[var(--ha-cyan)] underline">Risk Disclosure</a>.
        </div>
      </div>}

      {error && <p role="alert" className="mt-4 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      <div className="mt-6 flex items-center justify-between gap-3">
        {step > 0 ? <button type="button" onClick={() => setStep(step - 1)} className="ha-btn-ghost"><ArrowLeft size={15}/> Back</button> : <span/>}
        {step < 2
          ? <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="ha-btn-primary disabled:opacity-40">Continue <ArrowRight size={15}/></button>
          : <button type="button" disabled={saving} onClick={finish} className="ha-btn-primary disabled:opacity-60">
              {saving ? <Loader2 size={15} className="animate-spin"/> : null} Open my terminal <ArrowRight size={15}/></button>}
      </div>
    </div>
  </AuthShell>;
}
