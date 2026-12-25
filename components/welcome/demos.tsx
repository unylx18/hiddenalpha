"use client";

import { useEffect, useRef, useState } from "react";
import { Check, RotateCcw, ShieldAlert, X } from "lucide-react";
import { useI18n } from "@/components/i18n/provider";
import CoinIcon from "@/components/v2/coin-icon";
import { welcomeCopy, type WelcomeCopy } from "@/lib/i18n/welcome-copy";
import { compactUsd, formatPrice, type RadarRow } from "@/lib/trading/v2/market-pulse";
import { demoPlan, gainToRecover, losingStreak, REPLAY, REPLAY_FILL, replayCandles, type DemoCandle, type ReplayEnd } from "@/lib/welcome/demo-math";
import { stillMotion, useCountUp, useSeen } from "./motion";
import { vars } from "./vars";

export const useWelcomeCopy = (): WelcomeCopy => welcomeCopy[useI18n().locale];
/** Decimal comma in Indonesian, point in English. */
const useDec = () => { const { locale } = useI18n(); return (n: number) => n.toLocaleString(locale === "id" ? "id-ID" : "en-US", { maximumFractionDigits: 1 }); };
const usd = (n: number) => "$" + Math.round(n).toLocaleString("en-US");
const buzz = () => { try { navigator.vibrate?.(8); } catch { /* not supported */ } };

/* ---------- live heatmap in the hero ---------- */
export type HeatCoin = Pick<RadarRow, "symbol" | "base" | "price" | "change24h" | "turnover24h" | "funding" | "high24h" | "low24h" | "rangePos"> & { color: string };

export function HeatTiles({ coins }: { coins: HeatCoin[] }) {
  const t = useWelcomeCopy();
  const [at, setAt] = useState(0);
  const [touched, setTouched] = useState(false);
  // Walks through the coins on its own until someone taps one.
  useEffect(() => {
    if (touched || coins.length < 2 || stillMotion()) return;
    const timer = window.setInterval(() => { if (!document.hidden) setAt(i => (i + 1) % coins.length); }, 2600);
    return () => window.clearInterval(timer);
  }, [touched, coins.length]);
  const c = coins[Math.min(at, coins.length - 1)];
  if (!c) return null;
  const up = c.change24h >= 0;
  return <div data-live>
    <div className="wl-heat mt-4 grid grid-cols-4 gap-1.5">
      {coins.map((r, i) => <button key={r.symbol} type="button" aria-pressed={i === at} onClick={() => { setTouched(true); setAt(i); buzz(); }}
        style={{ background: r.color, ...vars({ "--i": i }) }} className="wl-tile rounded-lg px-1 py-2.5 text-center">
        <span className="block text-[12px] font-semibold text-white">{r.base}</span>
        <span className="block text-[11px] tabular-nums text-white/80">{r.change24h > 0 ? "+" : ""}{r.change24h.toFixed(2)}%</span>
        <span className="mt-0.5 block text-[10px] tabular-nums text-white/60">{formatPrice(r.price)}</span>
      </button>)}
    </div>
    <div className="mt-3 rounded-xl border border-[var(--ha-line)] bg-[var(--ha-panel-2)] p-3.5">
      <div key={c.symbol} className="wl-swap">
        <div className="flex items-center gap-2.5">
          <CoinIcon key={c.base} symbol={c.base} size={26}/>
          <b className="text-[15px]">{c.base}</b>
          <span className="ml-auto text-[15px] font-semibold tabular-nums">{formatPrice(c.price)}</span>
          <span className={"text-[13px] font-semibold tabular-nums " + (up ? "text-[var(--ha-bull)]" : "text-[var(--ha-bear)]")}>{up ? "+" : ""}{c.change24h.toFixed(2)}%</span>
        </div>
        <div className="wl-range-line mt-3" style={vars({ "--p": `${Math.min(100, Math.max(0, (c.rangePos ?? 0.5) * 100))}%` })}><i/></div>
        <div className="mt-1.5 flex justify-between text-[11px] tabular-nums text-[var(--ha-muted)]"><span>{formatPrice(c.low24h)}</span><span>{t.range}</span><span>{formatPrice(c.high24h)}</span></div>
        <div className="mt-2 flex justify-between text-[12px] text-[var(--ha-muted)]"><span>{t.turnover} <b className="text-[var(--ha-ink)]">{compactUsd(c.turnover24h)}</b></span>
          {c.funding !== null && <span>{t.funding} <b className="tabular-nums text-[var(--ha-ink)]">{(c.funding * 100).toFixed(4)}%</b></span>}</div>
      </div>
    </div>
    <p className="mt-2.5 text-center text-[11px] text-[var(--ha-muted)]">{t.tapCoin}</p>
  </div>;
}

/* ---------- shared candle drawing ---------- */
function Candles({ data, lo, hi, slots, pop = false }: { data: DemoCandle[]; lo: number; hi: number; slots: number; pop?: boolean }) {
  const y = (p: number) => Number((((hi - p) / (hi - lo)) * 100).toFixed(2));
  return <div className="absolute inset-y-0 left-2 right-[74px]" aria-hidden="true">
    {data.map((k, i) => <span key={i} className={"wl-k " + (k.c >= k.o ? "up " : "") + (pop ? "pop" : "")} style={{ left: `${((i / slots) * 100).toFixed(2)}%`, width: `${(70 / slots).toFixed(2)}%`, top: `${y(k.h)}%`, height: `${(y(k.l) - y(k.h)).toFixed(2)}%` }}>
      <i style={{ top: `${(((k.h - Math.max(k.o, k.c)) / (k.h - k.l)) * 100).toFixed(2)}%`, bottom: `${(((Math.min(k.o, k.c) - k.l) / (k.h - k.l)) * 100).toFixed(2)}%` }}/>
    </span>)}
  </div>;
}

/* ---------- drag the plan ---------- */
const P_HI = 118, P_LO = 90, ENTRY = 100, CAPITAL = 1000;
const SAMPLE: DemoCandle[] = [96, 97.4, 95.8, 98.2, 97.1, 99.5, 101.6, 100.4, 102.8, 101.2, 99.1, 97.9, 99.6, 98.7, 100].map((c, i, a) => {
  const o = i ? a[i - 1] : 94.8, w = 0.4 + ((i * 5) % 4) * 0.25;
  return { o, c, h: Math.max(o, c) + w, l: Math.min(o, c) - w };
});
const RISKS = [0.5, 1, 2, 5];

/** A price line that can be dragged, or moved with the arrow keys. */
function Handle({ label, value, min, max, color, onGrab, onMove }: { label: string; value: number; min: number; max: number; color: string; onGrab: () => void; onMove: (v: number) => void }) {
  const move = (v: number) => { onGrab(); onMove(Math.min(max, Math.max(min, Math.round(v * 10) / 10))); };
  return <div role="slider" tabIndex={0} aria-label={label} aria-orientation="vertical" aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(value * 10) / 10}
    className="wl-level wl-grab" style={{ top: `${(((P_HI - value) / (P_HI - P_LO)) * 100).toFixed(2)}%`, color }}
    onPointerDown={e => { onGrab(); e.currentTarget.setPointerCapture(e.pointerId); buzz(); }}
    onPointerMove={e => {
      const box = e.currentTarget.parentElement?.getBoundingClientRect();
      if (box && e.currentTarget.hasPointerCapture(e.pointerId)) move(P_HI - ((e.clientY - box.top) / box.height) * (P_HI - P_LO));
    }}
    onKeyDown={e => {
      const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? 0.5 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -0.5 : 0;
      if (d) { e.preventDefault(); move(value + d); }
    }}><b>{label} {value.toFixed(1)}</b></div>;
}

export function PlanDemo() {
  const t = useWelcomeCopy(), dec = useDec();
  const [stop, setStop] = useState(97), [target, setTarget] = useState(106), [risk, setRisk] = useState(1);
  const touched = useRef(false);
  // Shows once that the stop moves, then hands it over.
  const ref = useSeen<HTMLDivElement>(() => {
    if (stillMotion()) return;
    let frame = 0; const began = performance.now() + 600;
    const step = (now: number) => {
      if (touched.current) return;
      const p = Math.min(1, Math.max(0, (now - began) / 3000));
      setStop(97 - Math.sin(p * Math.PI) * 4.5);
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  });
  const plan = demoPlan(CAPITAL, risk, ENTRY, stop, target);
  const position = useCountUp(plan.positionUsd, 260), gain = useCountUp(plan.gainUsd, 260), loss = useCountUp(plan.lossUsd, 260);
  const y = (p: number) => Number((((P_HI - p) / (P_HI - P_LO)) * 100).toFixed(2));
  const hold = () => { touched.current = true; };
  const rr = dec(Math.floor(plan.rr * 10 + 1e-9) / 10);
  const state = risk > 2 ? "bad" : plan.rr < 1.5 ? "warn" : "ok";
  return <div ref={ref} className="wl-card" data-live>
    <div className="wl-chart h-[270px]">
      <span className="wl-zone" style={{ top: `${y(target)}%`, height: `${(y(ENTRY) - y(target)).toFixed(2)}%`, background: "rgba(34,211,138,.13)" }}/>
      <span className="wl-zone" style={{ top: `${y(ENTRY)}%`, height: `${(y(stop) - y(ENTRY)).toFixed(2)}%`, background: "rgba(255,90,102,.15)" }}/>
      <Candles data={SAMPLE} lo={P_LO} hi={P_HI} slots={SAMPLE.length}/>
      <div className="wl-level" style={{ top: `${y(ENTRY)}%`, color: "var(--ha-cyan)" }}><b>{t.plan.entry} {ENTRY}</b></div>
      <Handle label={t.plan.target} value={target} min={101} max={116.5} color="var(--ha-bull)" onGrab={hold} onMove={setTarget}/>
      <Handle label={t.plan.stop} value={stop} min={91.5} max={99} color="var(--ha-bear)" onGrab={hold} onMove={setStop}/>
    </div>
    <p className="mt-2.5 text-[12px] text-[var(--ha-muted)]">{t.plan.drag}</p>
    <div className="mt-3 grid grid-cols-3 gap-2">
      {([[t.plan.position, usd(position), "text-[var(--ha-ink)]"], [t.plan.loss, "−" + usd(loss), "text-[var(--ha-bear)]"], [t.plan.gain, "+" + usd(gain), "text-[var(--ha-bull)]"]] as const).map(([k, v, c]) =>
        <div key={k} className="rounded-xl bg-[var(--ha-raised)] px-3 py-2.5"><div className="text-[11px] leading-4 text-[var(--ha-muted)]">{k}</div><div className={"mt-1 text-[19px] font-semibold tabular-nums " + c}>{v}</div></div>)}
    </div>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
      <span className="text-[12px] text-[var(--ha-muted)]">{t.plan.risk}</span>
      <div className="flex gap-1.5">{RISKS.map(r => <button key={r} type="button" aria-pressed={r === risk} onClick={() => { touched.current = true; setRisk(r); buzz(); }} className="wl-pill">{dec(r)}%</button>)}</div>
    </div>
    <p className="wl-verdict mt-4" data-state={state} aria-live="polite"><span key={state}>{state === "bad" ? <ShieldAlert size={16}/> : state === "warn" ? <X size={16}/> : <Check size={16}/>}{state === "bad" ? t.plan.high : state === "warn" ? t.plan.low(rr) : t.plan.good(rr)}</span></p>
    <p className="mt-3 text-[11px] text-[var(--ha-muted)]">{t.sample}</p>
  </div>;
}

/* ---------- replay one signal ---------- */
const FULL: Record<ReplayEnd, DemoCandle[]> = { target: replayCandles("target"), stop: replayCandles("stop") };
const SLOTS = Math.max(FULL.target.length, FULL.stop.length);

export function ReplayDemo() {
  const t = useWelcomeCopy();
  const [end, setEnd] = useState<ReplayEnd>("target");
  const [shown, setShown] = useState(FULL.target.length);
  const timer = useRef(0);
  const play = (next: ReplayEnd) => {
    window.clearInterval(timer.current);
    setEnd(next);
    if (stillMotion()) { setShown(FULL[next].length); return; }
    let n = 3;
    setShown(n);
    timer.current = window.setInterval(() => {
      n += 1; setShown(n);
      if (n >= FULL[next].length) window.clearInterval(timer.current);
    }, 210);
  };
  const ref = useSeen<HTMLDivElement>(() => { play("target"); });
  useEffect(() => () => window.clearInterval(timer.current), []);
  const all = FULL[end], done = shown >= all.length, filled = shown > REPLAY_FILL;
  const step = done ? 3 : shown > REPLAY_FILL + 1 ? 2 : filled ? 1 : 0;
  const lo = 94.6, hi = 109.6, y = (p: number) => ((hi - p) / (hi - lo)) * 100;
  const text = done ? (end === "target" ? t.replay.won : t.replay.lost) : filled ? t.replay.run : t.replay.wait;
  return <div ref={ref} className="wl-card" data-live>
    <ol className="wl-steps">{t.replay.steps.map((s, i) => <li key={s} data-on={i <= step}><i>{i < step || done ? <Check size={12} strokeWidth={3}/> : i + 1}</i><span>{s}</span></li>)}</ol>
    <div className="wl-chart mt-4 h-[240px]" data-end={done ? end : undefined}>
      {filled && <>
        <span className="wl-zone wl-fade" style={{ top: `${y(REPLAY.target)}%`, height: `${y(REPLAY.entry) - y(REPLAY.target)}%`, background: "rgba(34,211,138,.09)" }}/>
        <span className="wl-zone wl-fade" style={{ top: `${y(REPLAY.entry)}%`, height: `${y(REPLAY.stop) - y(REPLAY.entry)}%`, background: "rgba(255,90,102,.11)" }}/>
      </>}
      <Candles data={all.slice(0, shown)} lo={lo} hi={hi} slots={SLOTS} pop/>
      {(["target", "entry", "stop"] as const).map(k => <div key={k} className="wl-level" style={{ top: `${y(REPLAY[k])}%`, color: k === "target" ? "var(--ha-bull)" : k === "stop" ? "var(--ha-bear)" : "var(--ha-cyan)" }}><b>{t.plan[k]} {REPLAY[k]}</b></div>)}
      {done && <span className="wl-stamp" data-end={end} aria-hidden="true">{end === "target" ? "+2R" : "−1R"}</span>}
    </div>
    <p className="wl-verdict mt-4" data-state={!done ? "info" : end === "target" ? "ok" : "bad"} aria-live="polite"><span key={text}>{text}</span></p>
    <button type="button" disabled={!done} onClick={() => play(end === "target" ? "stop" : "target")} className="ha-btn-ghost mt-3 min-h-[46px] w-full disabled:opacity-50"><RotateCcw size={15}/>{done ? t.replay.play : t.replay.playing}</button>
    <p className="mt-3 text-[11px] text-[var(--ha-muted)]">{t.sample}</p>
  </div>;
}

/* ---------- ten losses in a row ---------- */
export function StreakDemo({ risk, onRisk, max = 10, bare = false }: { risk?: number; onRisk?: (v: number) => void; max?: number; bare?: boolean }) {
  const t = useWelcomeCopy(), dec = useDec();
  const [own, setOwn] = useState(1);
  const value = risk ?? own, set = onRisk ?? setOwn;
  const bars = losingStreak(CAPITAL, value, 10), left = bars[10];
  const shown = useCountUp(left, 350);
  const state = value <= 2 ? "ok" : value <= 4 ? "warn" : "bad";
  return <div className={bare ? "" : "wl-card"} data-live>
    <div className="flex items-end justify-between gap-3">
      <div><p className="text-[12px] text-[var(--ha-muted)]">{t.streak.left}</p><p className="text-[38px] font-semibold leading-tight tracking-[-.04em] tabular-nums">{usd(shown)}</p></div>
      <span className="pb-1 text-[26px] font-semibold tabular-nums text-[var(--ha-cyan)]">{dec(value)}%</span>
    </div>
    <div className="wl-bars mt-3" data-state={state} role="img" aria-label={`${t.streak.aria}: ${usd(left)}`}>{bars.map((b, i) => <span key={i} style={{ height: `${((b / CAPITAL) * 100).toFixed(2)}%`, transitionDelay: `${i * 18}ms` }}/>)}</div>
    <label className="mt-3 block text-[12px] text-[var(--ha-muted)]">{t.streak.slider}
      <input type="range" min={0.5} max={max} step={0.5} value={value} onChange={e => set(Number(e.target.value))} aria-valuetext={`${dec(value)}%`} className="wl-slider"/></label>
    <div className="wl-verdict" data-state={state} aria-live="polite"><span key={state}>{state === "ok" ? t.streak.calm : state === "warn" ? t.streak.tight : t.streak.dry}</span></div>
    <p className="mt-2.5 text-center text-[13px] text-[var(--ha-muted)]">{t.streak.recover(gainToRecover(CAPITAL, left).toFixed(0))}</p>
  </div>;
}
