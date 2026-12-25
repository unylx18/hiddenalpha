"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { authCallbackUrl } from "@/lib/auth/site-url";
import { googleAuthEnabled } from "@/lib/auth/providers";
import { VIP_CODE_KEY } from "@/lib/billing/trial-claim";
import { useI18n } from "@/components/i18n/provider";
import type { Dictionary } from "@/lib/i18n/dictionary";

type Mode = "login" | "signup";
type Busy = "" | "password" | "magic" | "google" | "reset" | "resend";
type Phase = "" | "confirm" | "magic";

function GoogleIcon() {
  return <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
    <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"/>
  </svg>;
}

/** Supabase returns English messages; map the common ones. */
function translateAuthError(message: string, t: Dictionary["auth"]): string {
  const m = message.toLowerCase();
  if (m.includes("invalid login credentials")) return t.errCredentials;
  if (m.includes("email not confirmed")) return t.errConfirm;
  if (m.includes("already registered") || m.includes("already been registered")) return t.errRegistered;
  if (m.includes("password should be at least")) return t.errPassword;
  if (m.includes("rate limit") || m.includes("too many")) return t.errRate;
  if (m.includes("provider is not enabled")) return t.errGoogle;
  if (m.includes("invalid email") || m.includes("unable to validate email")) return t.errEmail;
  return message || t.errGeneric;
}

const input = "w-full rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3.5 py-2.5 text-[14px] text-[var(--ha-ink)] outline-none transition placeholder:text-[var(--ha-faint)] focus:border-[var(--ha-cyan)] disabled:opacity-60";

export default function AuthForm({ mode, next, referral, code }: { mode: Mode; next: string; referral?: string | null; code?: string | null }) {
  const { t } = useI18n();
  const a = t.auth;
  const googleOn = googleAuthEnabled();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<Busy>("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [phase, setPhase] = useState<Phase>("");
  const [cooldown, setCooldown] = useState(0);
  const lock = useRef(false);

  useEffect(() => {
    if (!referral) return;
    try { window.localStorage.setItem("hiddenalpha:referral", referral); } catch { /* ignore */ }
  }, [referral]);

  // Onboarding fills this in again after the email is confirmed.
  useEffect(() => {
    if (!code) return;
    try { window.localStorage.setItem(VIP_CODE_KEY, code); } catch { /* ignore */ }
  }, [code]);

  useEffect(() => {
    if (!phase || cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown(c => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [phase, cooldown]);

  const callback = (target: string) => authCallbackUrl(window.location.origin, target);
  const afterSignup = "/onboarding";
  const locked = busy !== "";

  function hold() {
    if (lock.current) return false;
    lock.current = true;
    return true;
  }
  function release() {
    lock.current = false;
    setBusy("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!hold()) return;
    setError(""); setNotice(""); setBusy("password");
    const supabase = createClient();
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.assign(next);
        return;
      }
      const { data, error } = await supabase.auth.signUp({
        email, password,
        options: { emailRedirectTo: callback(afterSignup), data: { display_name: name.trim() } },
      });
      if (error) throw error;
      // Confirm-email off: the session is already here. Don't wait on a second round trip.
      if (data.session) {
        window.location.assign(afterSignup);
        return;
      }
      setPhase("confirm");
      setCooldown(60);
      release();
    } catch (err) {
      setError(translateAuthError(err instanceof Error ? err.message : "", a));
      release();
    }
  }

  async function magicLink() {
    if (!email) { setError(a.needEmail); return; }
    if (!hold()) return;
    setError(""); setNotice(""); setBusy("magic");
    const { error } = await createClient().auth.signInWithOtp({
      email, options: { emailRedirectTo: callback(mode === "signup" ? afterSignup : next) },
    });
    if (error) {
      setError(translateAuthError(error.message, a));
      release();
      return;
    }
    setPhase("magic");
    setCooldown(60);
    release();
  }

  async function resend() {
    if (cooldown > 0 || !hold()) return;
    setError(""); setNotice(""); setBusy("resend");
    const supabase = createClient();
    const redirectTo = callback(phase === "confirm" || mode === "signup" ? afterSignup : next);
    const { error } = phase === "confirm"
      ? await supabase.auth.resend({ type: "signup", email, options: { emailRedirectTo: redirectTo } })
      : await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
    release();
    if (error) setError(translateAuthError(error.message, a));
    else { setNotice(a.resent); setCooldown(60); }
  }

  async function google() {
    if (!hold()) return;
    setError(""); setBusy("google");
    const { data, error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: callback(mode === "signup" ? afterSignup : next),
        skipBrowserRedirect: true,
      },
    });
    if (error || !data.url) {
      setError(translateAuthError(error?.message ?? "", a));
      release();
      return;
    }
    window.location.assign(data.url);
  }

  async function resetPassword() {
    if (!email) { setError(a.needEmailReset); return; }
    if (!hold()) return;
    setError(""); setNotice(""); setBusy("reset");
    const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: callback("/reset-password") });
    release();
    if (error) setError(translateAuthError(error.message, a)); else setNotice(a.resetSent(email));
  }

  if (phase) {
    return <div className="ha-panel space-y-4 p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,.8)]">
      <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-[var(--ha-cyan-soft)] text-[var(--ha-cyan)]">
        <Mail size={18}/>
      </div>
      <div className="text-center">
        <h2 className="text-[18px] font-bold">{a.checkTitle}</h2>
        <p className="mt-2 text-[13px] leading-6 text-[var(--ha-muted)]">
          {phase === "confirm" ? a.checkSignup(email) : a.checkMagic(email)}
        </p>
        <p className="mt-2 break-all text-[13px] font-semibold text-[var(--ha-ink)]">{email}</p>
        <p className="mt-2 text-[12px] leading-5 text-[var(--ha-faint)]">{a.checkSpam}</p>
      </div>
      {error && <p role="alert" className="rounded-lg border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-3 py-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-3 py-2 text-[12px] text-[var(--ha-bull)]">{notice}</p>}
      <button type="button" onClick={resend} disabled={locked || cooldown > 0}
        className="ha-btn-primary w-full justify-center py-3 text-[14px] disabled:opacity-60">
        {busy === "resend" && <Loader2 size={16} className="animate-spin"/>}
        {busy === "resend" ? a.processing : cooldown > 0 ? a.resendWait(cooldown) : a.resend}
      </button>
      {phase === "confirm"
        ? <p className="text-center text-[13px]"><Link href="/login" className="font-semibold text-[var(--ha-cyan)] hover:underline">{a.confirmedLogin}</Link></p>
        : <button type="button" onClick={() => { setPhase(""); setNotice(""); setError(""); }} className="w-full text-center text-[13px] font-semibold text-[var(--ha-muted)] hover:text-[var(--ha-ink)]">{a.backToForm}</button>}
    </div>;
  }

  return <div className="ha-panel p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,.8)]">
    {googleOn && <>
      <button type="button" onClick={google} disabled={locked}
        className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-white px-4 py-2.5 text-[14px] font-semibold text-[#1f1f1f] transition hover:bg-[#f1f3f4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ha-cyan)] disabled:opacity-60">
        {busy === "google" ? <Loader2 size={16} className="animate-spin"/> : <GoogleIcon/>} {busy === "google" ? a.processing : a.google}
      </button>
      <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[.16em] text-[var(--ha-faint)]">
        <span className="h-px flex-1 bg-[var(--ha-line)]"/>{a.or}<span className="h-px flex-1 bg-[var(--ha-line)]"/>
      </div>
    </>}

    <form onSubmit={submit} className="space-y-3.5" aria-busy={locked}>
      {mode === "signup" && <label className="block">
        <span className="mb-1.5 block text-[12px] font-semibold text-[var(--ha-muted)]">{a.name}</span>
        <input className={input} value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={80} placeholder={a.namePlaceholder} disabled={locked}/>
      </label>}
      <label className="block">
        <span className="mb-1.5 block text-[12px] font-semibold text-[var(--ha-muted)]">{a.email}</span>
        <input className={input} type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com" disabled={locked}/>
      </label>
      <label className="block">
        <span className="mb-1.5 flex items-center justify-between text-[12px] font-semibold text-[var(--ha-muted)]">
          {a.password}
          {mode === "login" && <button type="button" onClick={resetPassword} disabled={locked} className="font-semibold text-[var(--ha-cyan)] hover:underline disabled:opacity-60">{a.forgot}</button>}
        </span>
        <input className={input} type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)}
          autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "signup" ? a.passwordPlaceholder : ""} disabled={locked}/>
      </label>

      {error && <p role="alert" className="rounded-lg border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-3 py-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-3 py-2 text-[12px] text-[var(--ha-bull)]">{notice}</p>}

      <button type="submit" disabled={locked} className="ha-btn-primary w-full justify-center py-3 text-[14px] disabled:opacity-60" aria-busy={busy === "password"}>
        {busy === "password" && <Loader2 size={16} className="animate-spin"/>}
        {busy === "password" ? a.processing : mode === "login" ? a.loginSubmit : a.signupSubmit}
      </button>
    </form>

    <p className="mt-4 text-center">
      <button type="button" onClick={magicLink} disabled={locked}
        className="text-[12px] font-medium text-[var(--ha-faint)] underline-offset-2 hover:text-[var(--ha-muted)] hover:underline disabled:opacity-50">
        {busy === "magic" ? <Loader2 size={12} className="mr-1 inline animate-spin"/> : null}{busy === "magic" ? a.processing : a.magic}
      </button>
    </p>

    <p className="mt-5 text-center text-[13px] text-[var(--ha-muted)]">
      {mode === "login"
        ? <>{a.noAccount} <Link href="/signup" className="font-semibold text-[var(--ha-cyan)] hover:underline">{a.tryFree}</Link></>
        : <>{a.hasAccount} <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-[var(--ha-cyan)] hover:underline">{a.logIn}</Link></>}
    </p>
    {mode === "signup" && <p className="mt-3 text-center text-[11px] leading-5 text-[var(--ha-faint)]">
      {a.legal} <Link href="/terms" className="underline">{a.terms}</Link>,{" "}
      <Link href="/privacy" className="underline">{a.privacy}</Link>, <Link href="/risk-disclosure" className="underline">{a.risk}</Link>.
    </p>}
  </div>;
}
