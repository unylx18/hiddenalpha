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
    const db = createClient();
    // Invite code saved at signup: extends the trial to 14 days (checked server-side).
    try {
      const code = window.localStorage.getItem("hiddenalpha:referral");
      if (code) {
        await db.rpc("ha_claim_referral", { p_code: code });
        window.localStorage.removeItem("hiddenalpha:referral");
      }
    } catch { /* referral is optional */ }
    const { error } = await db.from("profiles").update({
      onboarding: { markets, experience, riskPercent: risk, alerts },
      onboarded_at: new Date().toISOString(),
    }).eq("id", userId);
    if (error) { setSaving(false); setError("Pengaturan gagal disimpan. Coba lagi."); return; }
    window.location.assign("/radar");
  }

  const steps = ["Market", "Risiko", "Alert"];
  const canNext = step === 0 ? Boolean(markets && experience) : true;

  return <AuthShell title={name ? `Halo, ${name.split(" ")[0]}` : "Selamat datang di Hidden Alpha"}
    subtitle={<>Tiga pertanyaan singkat untuk menyiapkan terminal kamu.{trialDaysLeft ? <> Trial kamu berlaku <b className="text-[var(--ha-ink)]">{trialDaysLeft} hari</b>.</> : null}</>}>
    <ol className="mb-5 flex items-center justify-center gap-2" aria-label="Progres pengaturan">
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
          <h2 className="mb-2.5 flex items-center gap-2 text-[13px] font-bold"><Target size={15} className="text-[var(--ha-cyan)]"/> Apa yang kamu trade?</h2>
          <div className="grid gap-2">
            <Choice value="crypto" current={markets} onPick={setMarkets} title="Crypto perpetual" hint="BTC, ETH, SOL dan ratusan koin lain. Sinyal memantau 29 koin utama."/>
            <Choice value="forex" current={markets} onPick={setMarkets} title="Forex & emas" hint="Chart dan analisis XAUUSD, EURUSD, GBPUSD."/>
            <Choice value="both" current={markets} onPick={setMarkets} title="Keduanya" hint="Ganti market dari bar atas."/>
          </div>
        </div>
        <div>
          <h2 className="mb-2.5 text-[13px] font-bold">Pengalaman trading</h2>
          <div className="grid gap-2 sm:grid-cols-3">
            <Choice value="new" current={experience} onPick={setExperience} title="Pemula" hint="Kurang dari 1 tahun"/>
            <Choice value="intermediate" current={experience} onPick={setExperience} title="Menengah" hint="1–3 tahun"/>
            <Choice value="experienced" current={experience} onPick={setExperience} title="Berpengalaman" hint="Lebih dari 3 tahun"/>
          </div>
        </div>
      </div>}

      {step === 1 && <div>
        <h2 className="mb-1 flex items-center gap-2 text-[13px] font-bold"><ShieldCheck size={15} className="text-[var(--ha-cyan)]"/> Berapa risiko per trade?</h2>
        <p className="mb-4 text-[12px] leading-5 text-[var(--ha-muted)]">Discipline Check akan memperingatkan setiap rencana trade yang melanggar aturan ini. Kebanyakan trader profesional memakai 1% atau kurang.</p>
        <div className="grid grid-cols-3 gap-2">
          {[0.5, 1, 2].map(v => <button key={v} type="button" aria-pressed={risk === v} onClick={() => setRisk(v)}
            className={"rounded-xl border p-4 text-center transition " + (risk === v ? "border-[var(--ha-cyan)] bg-[var(--ha-cyan-soft)]" : "border-[var(--ha-line)] hover:border-[var(--ha-line-strong)]")}>
            <div className="text-[22px] font-bold tabular-nums">{v}%</div>
            <div className="mt-1 text-[11px] text-[var(--ha-muted)]">{v === 0.5 ? "Konservatif" : v === 1 ? "Standar" : "Agresif"}</div>
          </button>)}
        </div>
        <p className="mt-4 text-[11px] leading-5 text-[var(--ha-faint)]">Bisa diubah kapan saja di Risk Manager → My rules.</p>
      </div>}

      {step === 2 && <div>
        <h2 className="mb-1 flex items-center gap-2 text-[13px] font-bold"><BellRing size={15} className="text-[var(--ha-cyan)]"/> Dapat notifikasi saat ada sinyal</h2>
        <p className="mb-4 text-[12px] leading-5 text-[var(--ha-muted)]">Notifikasi desktop menampilkan pair, arah, entry, take profit dan stop loss selama terminal terbuka di tab.{process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME?.trim() ? " Untuk alert di HP, hubungkan Telegram di halaman Akun." : " Alert Telegram belum diaktifkan."}</p>
        {alerts === "granted"
          ? <p className="flex items-center gap-2 rounded-lg border border-[var(--ha-bull-line)] bg-[var(--ha-bull-soft)] px-3 py-2.5 text-[13px] text-[var(--ha-bull)]"><Check size={15}/> Notifikasi aktif.</p>
          : alerts === "unsupported"
            ? <p className="text-[12px] text-[var(--ha-muted)]">Browser ini tidak mendukung notifikasi desktop. Ikon lonceng di terminal tetap menampilkan setiap sinyal baru.</p>
            : <button type="button" onClick={enableAlerts} className="ha-btn-ghost w-full justify-center py-3"><BellRing size={15}/> Aktifkan notifikasi desktop</button>}
        {alerts === "denied" && <p className="mt-2 text-[11px] text-[var(--ha-warn)]">Notifikasi diblokir di pengaturan browser. Kamu tetap bisa memakai ikon lonceng di aplikasi.</p>}
        <div className="mt-5 rounded-lg border border-[var(--ha-line)] p-3 text-[11px] leading-5 text-[var(--ha-muted)]">
          Sinyal berbasis aturan dan bersifat edukasi, bukan saran keuangan. Setiap trade adalah keputusanmu. Baca <a href="/risk-disclosure" className="text-[var(--ha-cyan)] underline">Pengungkapan Risiko</a>.
        </div>
      </div>}

      {error && <p role="alert" className="mt-4 text-[12px] text-[var(--ha-bear)]">{error}</p>}
      <div className="mt-6 flex items-center justify-between gap-3">
        {step > 0 ? <button type="button" onClick={() => setStep(step - 1)} className="ha-btn-ghost"><ArrowLeft size={15}/> Kembali</button> : <span/>}
        {step < 2
          ? <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="ha-btn-primary disabled:opacity-40">Lanjut <ArrowRight size={15}/></button>
          : <button type="button" disabled={saving} onClick={finish} className="ha-btn-primary disabled:opacity-60">
              {saving ? <Loader2 size={15} className="animate-spin"/> : null} Buka terminal saya <ArrowRight size={15}/></button>}
      </div>
    </div>
  </AuthShell>;
}
