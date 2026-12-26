"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BellRing, Check, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { afterOnboardingPath, onboardingFinishKey, type Experience, type Markets } from "@/lib/account/prefs";
import { claimInvite } from "@/lib/billing/claim-client";
import { referralTrialLength } from "@/lib/billing/plans";
import { DEFAULT_DISCIPLINE_RULES, DISCIPLINE_RULES_STORAGE_KEY } from "@/lib/trading/v2/discipline-rules";
import { telegramAlertsEnabled } from "@/lib/telegram/enabled";
import TelegramConnect, { type TelegramLink } from "@/components/account/telegram-connect";
import PushToggle from "@/components/account/push-toggle";
import RedeemCode from "@/components/account/redeem-code";
import { useI18n } from "@/components/i18n/provider";
import { LanguageSwitcher } from "@/components/i18n/language-switcher";
import { Logo, LogoMark } from "@/components/v2/logo-mark";
import { StreakDemo, useWelcomeCopy } from "@/components/welcome/demos";
import { IntroScene, RevealDoors } from "@/components/welcome/doors";
import { vars } from "@/components/welcome/vars";
import "@/components/welcome/welcome.css";

/** Everyone starts at 1% per trade. The slider changes it here, the Risk Calculator later. */
const DEFAULT_RISK = 1;
const buzz = () => { try { navigator.vibrate?.(8); } catch { /* not supported */ } };

/** Small candle groups that wake up when their market is picked. Decorative. */
const MINI: Record<Markets, readonly (readonly [number, number, string])[]> = {
  crypto: [[26, 9, "#ff5a66"], [34, -4, "#22d38a"], [20, -12, "#22d38a"], [38, 2, "#ff5a66"], [30, -9, "#22d38a"]],
  forex: [[18, 9, "#f5b942"], [20, 5, "#f5b942"], [22, 1, "#f5b942"], [22, -4, "#f5b942"], [24, -8, "#f5b942"]],
  both: [[30, 7, "#22c8f5"], [22, -6, "#f5b942"], [36, 2, "#22c8f5"], [24, -8, "#f5b942"], [32, -3, "#22c8f5"]],
};

export default function OnboardingFlow({ userId, name }: { userId: string; name: string | null }) {
  const { t, locale } = useI18n();
  const o = t.onboarding;
  const w = useWelcomeCopy(), b = w.ob;
  const telegramOn = telegramAlertsEnabled();
  const bot = (process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ?? "").replace(/^@/, "");
  /** 0 intro, 1 market, 2 risk, 3 alerts, 4 result */
  const [step, setStep] = useState(0);
  const [back, setBack] = useState(false);
  const [risk, setRisk] = useState(DEFAULT_RISK);
  const [trial, setTrial] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [markets, setMarkets] = useState<Markets | null>(null);
  const [experience, setExperience] = useState<Experience | null>(null);
  const [alerts, setAlerts] = useState<NotificationPermission | "unsupported">(
    typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [telegram, setTelegram] = useState<TelegramLink | null>(null);

  const heading = useRef<HTMLHeadingElement>(null);
  // Move keyboard and screen reader users to the new question.
  useEffect(() => { if (step > 0) { window.scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step, saved]);
  function go(next: number) { setBack(next < step); setError(""); setStep(next); buzz(); }

  async function enableAlerts() {
    if (typeof Notification === "undefined") return;
    setAlerts(await Notification.requestPermission());
  }

  async function finish() {
    if (saving) return;
    setSaving(true); setError("");
    // Keep the doors shut long enough to read, even on a fast connection.
    const pause = new Promise(resolve => window.setTimeout(resolve, 1400));
    try {
      window.localStorage.setItem(DISCIPLINE_RULES_STORAGE_KEY, JSON.stringify({ ...DEFAULT_DISCIPLINE_RULES, maxRiskPercent: risk }));
    } catch { /* private mode: rules stay at defaults */ }
    try {
      // Only an invited friend gets VIP here. A retry keeps the first answer.
      if (await claimInvite() === "granted") setTrial(b.trialOn(referralTrialLength(locale)));
      const { error: saveError } = await createClient().from("profiles").update({
        onboarding: { markets, experience, riskPercent: risk, alerts },
        onboarded_at: new Date().toISOString(),
      }).eq("id", userId);
      if (saveError) { setError(o.saveFailed); return; }
      await pause;
      setSaved(true);
      try { navigator.vibrate?.([12, 60, 20]); } catch { /* not supported */ }
    } catch { setError(o.saveFailed); }
    finally { setSaving(false); }
  }

  // Full load, so the app reads the finished profile and the new trial.
  const leave = (path: string) => window.location.assign(path);
  const first = name?.trim().split(/\s+/)[0]?.slice(0, 24);
  const wanted = afterOnboardingPath(experience, markets);
  // Live signals are locked on a free account, so it starts at the guide or the radar.
  const dest = trial || wanted === "/guide" ? wanted : "/radar";
  const finishLabel = { finishGuide: b.guide, finishRadar: b.radar, finishSignals: b.signals }[onboardingFinishKey(dest)];
  const title = "text-[28px] font-semibold leading-[1.15] tracking-[-.03em] sm:text-[32px]";
  const lead = "mt-2 text-[15px] leading-6 text-[var(--ha-muted)]";
  const marketNames: Record<Markets, [string, string]> = { crypto: [o.crypto, o.cryptoHint], forex: [o.forex, o.forexHint], both: [o.both, o.bothHint] };
  const levels: [Experience, string, string][] = [["new", o.new, o.newHint], ["intermediate", o.mid, o.midHint], ["experienced", o.experienced, o.experiencedHint]];

  return <main className="wl-ob" style={vars({ "--step": step })}>
    <div className="mx-auto flex min-h-[100svh] max-w-lg flex-col px-5 pt-[max(1.25rem,env(safe-area-inset-top))]">
      {step === 0 && <header className="flex items-center justify-between"><Logo size={32}/><LanguageSwitcher compact/></header>}
      {step > 0 && step < 4 && <div className="mb-6 flex items-center gap-4">
        <button type="button" onClick={() => go(step - 1)} aria-label={o.back} className="-ml-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-[var(--ha-muted)]"><ArrowLeft size={21}/></button>
        <div role="progressbar" aria-label={o.progress} aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-valuetext={b.stepOf(step)} className="wl-track">{[1, 2, 3].map(n => <span key={n} data-on={n <= step}/>)}</div>
        <span aria-hidden="true" className="text-[13px] tabular-nums text-[var(--ha-muted)]">{step}/3</span>
      </div>}

      {step === 0 && <div className="flex flex-1 flex-col text-center">
        <div className="flex flex-1 items-center justify-center"><IntroScene t={w}/></div>
        <div className="pb-6">
          <p className="wl-rise mb-2 text-[15px] font-medium text-[var(--ha-cyan)]">{first ? o.hello(first) : o.welcome}</p>
          <h1 className={"wl-rise " + title} style={vars({ "--i": 1 })}>{b.introTitle}</h1>
          <p className={"wl-rise mx-auto max-w-sm " + lead} style={vars({ "--i": 2 })}>{b.introBody}</p>
        </div>
      </div>}

      {step > 0 && step < 4 && <div key={step} className="wl-step flex-1 pb-6" data-back={back}>
        {step === 1 && <>
          <h1 ref={heading} tabIndex={-1} className={title}>{b.marketTitle}</h1>
          <p className={lead}>{b.marketBody}</p>
          <div className="mt-6 grid gap-3">
            {(["crypto", "forex", "both"] as const).map(m => <button key={m} type="button" aria-pressed={markets === m} onClick={() => { setMarkets(m); buzz(); }} className="wl-pick">
              <span className="wl-mini" aria-hidden="true">{MINI[m].map(([h, y, c], i) => <i key={i} style={vars({ "--h": `${h}px`, "--y": `${y}px`, "--c": c, "--i": i })}/>)}</span>
              <span className="min-w-0"><span className="block text-[17px] font-semibold">{marketNames[m][0]}</span><span className="mt-0.5 block text-[13px] leading-5 text-[var(--ha-muted)]">{marketNames[m][1]}</span></span>
              <span className="wl-tick" aria-hidden="true"><Check size={15} strokeWidth={3}/></span>
            </button>)}
          </div>
        </>}

        {step === 2 && <>
          <h1 ref={heading} tabIndex={-1} className={title}>{b.riskTitle}</h1>
          <p className={lead}>{b.riskBody}</p>
          <div role="group" aria-label={o.experience} className="mt-5 grid grid-cols-3 gap-2">
            {levels.map(([key, label, hint]) => <button key={key} type="button" aria-pressed={experience === key} onClick={() => { setExperience(key); buzz(); }} className="wl-level-pick">
              <span className="block text-[12px] font-semibold sm:text-[13px]">{label}</span><span className="block text-[11px] leading-4 text-[var(--ha-muted)]">{hint}</span></button>)}
          </div>
          <div className="mt-4 rounded-[22px] border border-[var(--ha-line-strong)] bg-[var(--ha-surface)] p-4"><StreakDemo bare max={5} risk={risk} onRisk={setRisk}/></div>
          <p className="mt-3 text-center text-[12px] leading-5 text-[var(--ha-muted)]">{b.riskSaved}</p>
        </>}

        {step === 3 && <>
          <div className="wl-phone" aria-hidden="true"><div className="wl-note"><LogoMark compact framed className="h-8 w-8 shrink-0"/><span className="min-w-0"><b>{b.sampleSignal}</b><small>{b.samplePlan}</small></span></div></div>
          <h1 ref={heading} tabIndex={-1} className={"text-center " + title}>{b.alertTitle}</h1>
          <p className={"mb-5 text-center " + lead}>{o.alertBody}</p>
          {alerts === "granted"
            ? <p className="wl-swap flex items-center gap-2 rounded-xl border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-4 py-3 text-[14px] text-[var(--ha-bull)]"><Check size={16}/> {o.alertOn}</p>
            : alerts === "unsupported"
              ? <p className="text-[13px] text-[var(--ha-muted)]">{o.alertUnsupported}</p>
              : <button type="button" onClick={enableAlerts} className="ha-btn-ghost wl-big"><BellRing size={17}/> {o.enable}</button>}
          {alerts === "denied" && <p className="mt-2 text-[12px] text-[var(--ha-warn)]">{o.alertDenied}</p>}
          <div className="mt-3"><PushToggle/></div>
          {telegramOn && bot && <div className="mt-3">{telegram
            ? <p role="status" className="flex items-center gap-2 text-[14px] text-[var(--ha-bull)]"><Check size={16}/> {t.account.telegramConnected(telegram.username ?? "")}</p>
            : <TelegramConnect userId={userId} bot={bot} onLinked={setTelegram} className="ha-btn-ghost wl-big"/>}</div>}
          {telegramOn && <p className="mt-2 text-[12px] leading-5 text-[var(--ha-muted)]">{o.alertTelegram}</p>}
          <p className="mt-5 text-[12px] leading-5 text-[var(--ha-muted)]">{o.legal} <a href="/risk-disclosure" className="text-[var(--ha-cyan)] underline">{o.riskLink}</a>.</p>
          {error && <p role="alert" className="mt-3 text-[13px] text-[var(--ha-bear)]">{error}</p>}
        </>}
      </div>}

      {step === 4 && <div className="flex flex-1 flex-col justify-center py-8 text-center" aria-live="polite">
        {!error && <RevealDoors open={saved}/>}
        {!error && !saved && <p role="status" className="mt-6 text-[16px] font-medium text-[var(--ha-muted)]">{b.working}</p>}
        {saved && <>
          <h1 ref={heading} tabIndex={-1} className={"wl-rise mt-6 " + title}>{b.ready}</h1>
          <p className={"wl-rise " + lead + (trial ? " !text-[var(--ha-bull)]" : "")} style={vars({ "--i": 1 })}>{trial ?? b.trialOff}</p>
          {!trial && <div className="wl-rise mt-5" style={vars({ "--i": 2 })}><RedeemCode ask onDone={text => { setTrial(text); buzz(); }}/></div>}
          <dl className="wl-rise mt-4 divide-y divide-[var(--ha-line)] rounded-2xl border border-[var(--ha-line-strong)] bg-[var(--ha-surface)] px-4 text-[14px]" style={vars({ "--i": 3 })}>
            {[[b.sumMarket, markets ? marketNames[markets][0] : "–"], [b.sumRisk, `${risk.toLocaleString(locale === "id" ? "id-ID" : "en-US")}% ${b.perTrade}`], [b.sumAlert, alerts === "granted" ? b.on : b.off]].map(([k, v]) =>
              <div key={k} className="flex justify-between gap-3 py-3"><dt className="text-[var(--ha-muted)]">{k}</dt><dd className="font-medium">{v}</dd></div>)}
          </dl>
        </>}
        {error && <p role="alert" className="rounded-2xl border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] p-4 text-[15px] leading-6">{error}</p>}
      </div>}

      <div className="sticky bottom-0 z-10 -mx-5 mt-auto bg-gradient-to-t from-[var(--ha-bg)] via-[var(--ha-bg)] to-transparent px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-6">
        {step === 0 && <>
          <button type="button" onClick={() => go(1)} className="ha-btn-primary wl-big">{b.start} <ArrowRight size={19}/></button>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-[13px] text-[var(--ha-muted)]"><ShieldCheck size={15} className="text-[var(--ha-cyan)]"/>{b.minute}</p>
        </>}
        {step === 1 && <button type="button" disabled={!markets} onClick={() => go(2)} className="ha-btn-primary wl-big">{o.next} <ArrowRight size={19}/></button>}
        {step === 2 && <button type="button" disabled={!experience} onClick={() => go(3)} className="ha-btn-primary wl-big">{o.next} <ArrowRight size={19}/></button>}
        {step === 3 && <button type="button" onClick={() => { go(4); void finish(); }} className="ha-btn-primary wl-big">{b.see} <ArrowRight size={19}/></button>}
        {step === 4 && error && <div className="flex gap-3">
          <button type="button" onClick={() => go(3)} className="ha-btn-ghost px-5">{o.back}</button>
          <button type="button" disabled={saving} onClick={() => void finish()} className="ha-btn-primary wl-big flex-1">{b.retry}</button>
        </div>}
        {step === 4 && saved && <div className="wl-rise grid gap-1" style={vars({ "--i": 5 })}>
          <button type="button" onClick={() => leave(dest)} className="ha-btn-primary wl-big">{finishLabel} <ArrowRight size={19}/></button>
          {trial && dest !== "/radar" && <button type="button" onClick={() => leave("/radar")} className="min-h-12 text-[15px] font-medium text-[var(--ha-muted)]">{b.orRadar}</button>}
          {!trial && <a href="/billing" className="flex min-h-12 items-center justify-center text-[15px] font-medium text-[var(--ha-cyan)]">{b.plans}</a>}
        </div>}
      </div>
    </div>
  </main>;
}
