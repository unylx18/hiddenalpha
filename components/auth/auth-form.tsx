"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { TRIAL_DAYS } from "@/lib/billing/plans";

type Mode = "login" | "signup";

function GoogleIcon() {
  return <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
    <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.4-1.7 4.1-5.5 4.1-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.4 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12s4.3 9.6 9.6 9.6c5.5 0 9.2-3.9 9.2-9.4 0-.6-.1-1.1-.2-1.6H12z"/>
  </svg>;
}

const input = "w-full rounded-lg border border-[var(--ha-line-strong)] bg-[var(--ha-bg)] px-3.5 py-2.5 text-[14px] text-[var(--ha-ink)] outline-none transition placeholder:text-[var(--ha-faint)] focus:border-[var(--ha-cyan)]";

export default function AuthForm({ mode, next }: { mode: Mode; next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState<"" | "password" | "magic" | "google" | "reset">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const callback = (target: string) =>
    `${window.location.origin}/auth/callback?next=${encodeURIComponent(target)}`;
  const afterSignup = "/onboarding";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setNotice(""); setBusy("password");
    const supabase = createClient();
    try {
      if (mode === "login") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        window.location.assign(next);
      } else {
        const { data, error } = await supabase.auth.signUp({
          email, password,
          options: { emailRedirectTo: callback(afterSignup), data: { display_name: name.trim() } },
        });
        if (error) throw error;
        if (data.session) window.location.assign(afterSignup);
        else setNotice(`We sent a confirmation link to ${email}. Open it to start your ${TRIAL_DAYS}-day trial.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    } finally { setBusy(""); }
  }

  async function magicLink() {
    if (!email) { setError("Enter your email first."); return; }
    setError(""); setNotice(""); setBusy("magic");
    const { error } = await createClient().auth.signInWithOtp({
      email, options: { emailRedirectTo: callback(mode === "signup" ? afterSignup : next) },
    });
    setBusy("");
    if (error) setError(error.message); else setNotice(`Check ${email} for a sign-in link.`);
  }

  async function google() {
    setError(""); setBusy("google");
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google", options: { redirectTo: callback(mode === "signup" ? afterSignup : next) },
    });
    if (error) { setBusy(""); setError(error.message); }
  }

  async function resetPassword() {
    if (!email) { setError("Enter your email first, then tap reset."); return; }
    setError(""); setNotice(""); setBusy("reset");
    const { error } = await createClient().auth.resetPasswordForEmail(email, { redirectTo: callback("/reset-password") });
    setBusy("");
    if (error) setError(error.message); else setNotice(`If ${email} has an account, a reset link is on its way.`);
  }

  return <div className="ha-panel p-6 shadow-[0_30px_80px_-30px_rgba(0,0,0,.8)]">
    <button type="button" onClick={google} disabled={!!busy}
      className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-white px-4 py-2.5 text-[14px] font-semibold text-[#1f1f1f] transition hover:bg-[#f1f3f4] disabled:opacity-60">
      {busy === "google" ? <Loader2 size={16} className="animate-spin"/> : <GoogleIcon/>} Continue with Google
    </button>

    <div className="my-5 flex items-center gap-3 text-[11px] uppercase tracking-[.16em] text-[var(--ha-faint)]">
      <span className="h-px flex-1 bg-[var(--ha-line)]"/>or<span className="h-px flex-1 bg-[var(--ha-line)]"/>
    </div>

    <form onSubmit={submit} className="space-y-3.5">
      {mode === "signup" && <label className="block">
        <span className="mb-1.5 block text-[12px] font-semibold text-[var(--ha-muted)]">Name</span>
        <input className={input} value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={80} placeholder="How should we call you?"/>
      </label>}
      <label className="block">
        <span className="mb-1.5 block text-[12px] font-semibold text-[var(--ha-muted)]">Email</span>
        <input className={input} type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" placeholder="you@example.com"/>
      </label>
      <label className="block">
        <span className="mb-1.5 flex items-center justify-between text-[12px] font-semibold text-[var(--ha-muted)]">
          Password
          {mode === "login" && <button type="button" onClick={resetPassword} className="font-semibold text-[var(--ha-cyan)] hover:underline">Forgot?</button>}
        </span>
        <input className={input} type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)}
          autoComplete={mode === "login" ? "current-password" : "new-password"} placeholder={mode === "signup" ? "At least 8 characters" : ""}/>
      </label>

      {error && <p role="alert" className="rounded-lg border border-[var(--ha-bear-line)] bg-[var(--ha-bear-soft)] px-3 py-2 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      {notice && <p role="status" className="rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-3 py-2 text-[12px] text-[var(--ha-bull)]">{notice}</p>}

      <button type="submit" disabled={!!busy} className="ha-btn-primary w-full justify-center py-3 text-[14px] disabled:opacity-60">
        {busy === "password" && <Loader2 size={16} className="animate-spin"/>}
        {mode === "login" ? "Sign in" : `Start ${TRIAL_DAYS}-day free trial`}
      </button>
      <button type="button" onClick={magicLink} disabled={!!busy}
        className="ha-btn-ghost w-full justify-center py-2.5 text-[13px] disabled:opacity-60">
        {busy === "magic" ? <Loader2 size={15} className="animate-spin"/> : <Mail size={15}/>} Email me a sign-in link instead
      </button>
    </form>

    <p className="mt-5 text-center text-[13px] text-[var(--ha-muted)]">
      {mode === "login"
        ? <>New to Hidden Alpha? <Link href="/signup" className="font-semibold text-[var(--ha-cyan)] hover:underline">Start a free trial</Link></>
        : <>Already have an account? <Link href={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-[var(--ha-cyan)] hover:underline">Sign in</Link></>}
    </p>
    {mode === "signup" && <p className="mt-3 text-center text-[11px] leading-5 text-[var(--ha-faint)]">
      No card needed for the trial. By continuing you agree to the <Link href="/terms" className="underline">Terms</Link>,{" "}
      <Link href="/privacy" className="underline">Privacy Policy</Link> and <Link href="/risk-disclosure" className="underline">Risk Disclosure</Link>.
    </p>}
  </div>;
}
