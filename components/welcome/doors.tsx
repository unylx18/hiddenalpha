import type { WelcomeCopy } from "@/lib/i18n/welcome-copy";
import { REPLAY } from "@/lib/welcome/demo-math";
import CoinIcon from "@/components/v2/coin-icon";
import { vars } from "./vars";

const CANDLES = [
  { x: 456, y: [412, 698], b: [552, 118], c: "#ff5a66" },
  { x: 513, y: [328, 698], b: [407, 210], c: "#22c8f5" },
  { x: 569, y: [328, 624], b: [354, 118], c: "#22d38a" },
] as const;

/** The logo as moving parts: two doors and three candles. Decorative; moved with CSS only. */
export function Doors({ className = "" }: { className?: string }) {
  return <svg viewBox="162 162 700 700" className={"wl-doors " + className} aria-hidden="true" fill="none">
    <defs>
      <radialGradient id="wl-light"><stop offset="0" stopColor="#d8f7ff" stopOpacity=".95"/><stop offset=".35" stopColor="#22c8f5" stopOpacity=".42"/><stop offset="1" stopColor="#22c8f5" stopOpacity="0"/></radialGradient>
      <linearGradient id="wl-door" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b4f94"/><stop offset="1" stopColor="#061f3d"/></linearGradient>
    </defs>
    <circle cx="512" cy="512" r="330" fill="url(#wl-light)" className="wl-light"/>
    {CANDLES.map((k, i) => <g key={k.x} className="wl-candle" style={vars({ "--i": i })}>
      <path d={`M${k.x} ${k.y[0]}V${k.y[1]}`} stroke={k.c} strokeWidth="12" strokeLinecap="round"/>
      <rect x={k.x - 21} y={k.b[0]} width="42" height={k.b[1]} rx="5" fill={k.c}/>
    </g>)}
    <g stroke="#22c8f5" strokeWidth="22" strokeLinejoin="round" fill="url(#wl-door)">
      <path className="wl-door wl-door-l" d="M212 215 412 330v367L212 812Z"/>
      <path className="wl-door wl-door-r" d="M812 215 612 330v367l200 115Z"/>
    </g>
  </svg>;
}

const COINS = [["BTC", -118, -104], ["ETH", 112, -118], ["SOL", -134, 26], ["XRP", 132, 14], ["DOGE", 2, -156]] as const;

/** Scattered coins fly into the doors; one written plan comes out. Loops, decorative. */
export function IntroScene({ t }: { t: WelcomeCopy }) {
  return <div className="wl-intro" aria-hidden="true">
    <Doors/>
    {COINS.map(([s, x, y], i) => <span key={s} className="wl-coin" style={vars({ "--x": `${x}px`, "--y": `${y}px`, "--i": i })}><CoinIcon symbol={s} size={34}/></span>)}
    <div className="wl-plan-card">
      <span className="wl-tag">{t.ob.card}</span>
      {([[t.plan.target, REPLAY.target, "var(--ha-bull)"], [t.plan.entry, REPLAY.entry, "var(--ha-cyan)"], [t.plan.stop, REPLAY.stop, "var(--ha-bear)"]] as const).map(([k, v, c], i) =>
        <p key={k} style={vars({ "--i": i })}><i style={{ background: c }}/><span>{k}</span><b>{v}</b></p>)}
    </div>
  </div>;
}

const SPARKS = Array.from({ length: 22 }, (_, i) => ({ "--a": `${Math.round((i / 22) * 360 + (i % 3) * 9)}deg`, "--d": `${120 + (i * 47) % 95}px`, "--s": `${4 + (i % 4) * 2}px`, "--i": i } as const));

/** Shut and breathing while the account is saved, then opens. */
export function RevealDoors({ open }: { open: boolean }) {
  return <div className={"wl-reveal " + (open ? "is-open" : "is-busy")} aria-hidden="true">
    <Doors/>
    {open && SPARKS.map((s, i) => <span key={i} className="wl-spark" style={vars(s)}/>)}
  </div>;
}
