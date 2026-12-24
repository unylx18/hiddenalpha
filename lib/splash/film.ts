/**
 * Hidden Alpha opening film, drawn on a 2D canvas. One source for two places: the web
 * overlay (components/splash) and the Android app (android/, bundled by
 * scripts/build-android-splash.sh). Pure function of time, so any frame can be rendered.
 *
 * Story: a price line runs into two closed doors, the doors swing open into the logo,
 * three candles rise between them, then the camera flies through the doorway into the app.
 */
export const SPLASH_SECONDS = 2.9;
const EXIT = 2.2;

type Ctx = CanvasRenderingContext2D;
export type SplashOptions = {
  /** Cut the doorway out of the canvas so the page behind shows through. */
  through?: boolean;
  font?: string;
};

const clamp = (n: number) => Math.min(1, Math.max(0, n));
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const outCubic = (k: number) => 1 - (1 - k) ** 3;
const outExpo = (k: number) => (k >= 1 ? 1 : 1 - 2 ** (-10 * k));
const inCubic = (k: number) => k * k * k;
const inOut = (k: number) => (k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
const outBack = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
const noise = (i: number) => { const s = Math.sin(i * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };

/** Small random walk that ends on the doorway: x 0..1, y -1..1. */
const LINE = (() => {
  const pts: [number, number][] = [];
  let y = 0.9;
  for (let i = 0; i <= 26; i++) { y += (noise(i) - 0.56) * 0.34; pts.push([i / 26, y]); }
  const last = pts[26][1];
  return pts.map(([x, v]) => [x, v - last * x] as [number, number]);
})();

const CANDLES = [
  { x: 456, wick: [412, 698], body: [552, 670], c: ["#f7b3b7", "#e5303c"], at: 0.98 },
  { x: 513, wick: [328, 698], body: [407, 617], c: ["#3cc4ff", "#0a5fae"], at: 1.06 },
  { x: 569, wick: [328, 624], body: [354, 472], c: ["#22d38a", "#a3ddc1"], at: 1.14 },
] as const;

function glow(c: Ctx, x: number, y: number, r: number, rgb: string, a: number) {
  if (a <= 0 || r <= 0) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb},${a})`);
  g.addColorStop(0.25, `rgba(${rgb},${a * 0.5})`);
  g.addColorStop(0.55, `rgba(${rgb},${a * 0.14})`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** `side` -1 left, 1 right. `open` 0 shut, 1 logo pose, above 1 swings past it. */
function doorPath(c: Ctx, side: -1 | 1, open: number, inset = 0) {
  const X = (v: number) => (side < 0 ? v : 1024 - v);
  const edge = lerp(508, 412, open), drop = 115 * open;
  const o = 212 + inset, i = Math.max(o + 1, edge - inset);
  c.beginPath();
  c.moveTo(X(o), 215 + inset * 1.9);
  c.lineTo(X(i), 215 + drop + inset * 0.7);
  c.lineTo(X(i), 812 - drop - inset * 0.7);
  c.lineTo(X(o), 812 - inset * 1.9);
  c.closePath();
}

export function drawSplash(c: Ctx, w: number, h: number, t: number, opts: SplashOptions = {}) {
  const font = opts.font ?? "system-ui, sans-serif";
  const base = Math.min(w, h * 0.62);
  const size = Math.min(base * 0.8, 400), k = size / 1024;
  const cx = w / 2, cy = h / 2 - size * 0.16;
  const fly = seg(t, EXIT, SPLASH_SECONDS), zoom = 1 + inCubic(fly) * (Math.max(w, h) / size) * 4.2;

  c.clearRect(0, 0, w, h);
  c.fillStyle = "#03090f";
  c.fillRect(0, 0, w, h);

  // depth: navy pool of light that swells when the doors open
  const lit = outCubic(seg(t, 0.62, 1.3));
  glow(c, cx, cy, Math.max(w, h) * (0.45 + 0.2 * lit), "14,96,160", 0.1 + 0.26 * lit);

  // faint chart grid, drifting towards the viewer
  const grid = seg(t, 0, 0.4) * (1 - fly);
  if (grid > 0) {
    c.strokeStyle = `rgba(90,170,220,${0.07 * grid})`;
    c.lineWidth = 1;
    const step = base / 7, off = (t * 14) % step;
    c.beginPath();
    for (let x = (cx % step) - step; x < w + step; x += step) { c.moveTo(x, 0); c.lineTo(x, h); }
    for (let y = -step + off; y < h + step; y += step) { c.moveTo(0, y); c.lineTo(w, y); }
    c.stroke();
  }

  // 1. price line runs in from the left edge
  const run = inOut(seg(t, 0.05, 0.68)), tail = inOut(seg(t, 0.5, 0.95));
  if (run > 0 && tail < 1) {
    const at = (p: number): [number, number] => {
      const f = p * 26, i = Math.min(25, Math.floor(f)), [a, b] = [LINE[i], LINE[i + 1]], m = f - i;
      return [lerp(-10, cx, lerp(a[0], b[0], m)), cy + lerp(a[1], b[1], m) * size * 0.42];
    };
    const trace = () => {
      c.beginPath();
      c.moveTo(...at(tail));
      for (let i = 1; i < 26; i++) if (i / 26 > tail && i / 26 < run) c.lineTo(...at(i / 26));
      c.lineTo(...at(run));
      c.stroke();
    };
    c.lineJoin = c.lineCap = "round";
    c.strokeStyle = "rgba(34,200,245,.16)"; c.lineWidth = size * 0.05; trace();
    c.strokeStyle = "#22c8f5"; c.lineWidth = Math.max(2, size * 0.013); trace();
    const [hx, hy] = at(run), a = 1 - seg(t, 0.66, 0.8);
    glow(c, hx, hy, size * 0.3, "120,225,255", 0.9 * a);
    c.fillStyle = `rgba(255,255,255,${a})`;
    c.beginPath(); c.arc(hx, hy, size * 0.02, 0, 7); c.fill();
  }

  // 2. doors, in logo space
  const swing = seg(t, 0.68, 1.3);
  const open = (swing > 0 ? outBack(swing) : 0) + inCubic(seg(fly, 0, 0.8)) * 0.75;
  const draw = inOut(seg(t, 0.18, 0.66));
  c.save();
  c.translate(cx, cy);
  c.scale(k * zoom, k * zoom);
  c.translate(-512, -513);

  const slit = seg(t, 0.55, 0.7) * (1 - seg(t, 0.8, 1.5));
  if (slit > 0) glow(c, 512, 513, 1100, "150,232,255", 0.75 * slit);
  glow(c, 512, 513, 420, "34,200,245", 0.3 * lit * (1 - fly));

  // candles stand behind the doors, so clip them to the doorway while it opens
  const left = Math.max(212, lerp(508, 412, open));
  c.save();
  c.beginPath(); c.rect(left, 0, 1024 - left * 2, 1024); c.clip();
  const gone = 1 - seg(fly, 0.1, 0.55);
  for (const d of CANDLES) {
    const g = seg(t, d.at - 0.12, d.at + 0.34);
    if (g <= 0 || gone <= 0) continue;
    const grow = outBack(g), mid = (d.body[0] + d.body[1]) / 2, half = ((d.body[1] - d.body[0]) / 2) * Math.max(0, grow);
    const wickMid = (d.wick[0] + d.wick[1]) / 2, wickHalf = ((d.wick[1] - d.wick[0]) / 2) * outCubic(g);
    const spread = (d.x - 512) * fly * 3, lift = (1 - outCubic(g)) * 60;
    c.globalAlpha = gone;
    c.strokeStyle = "#1fd8ff"; c.lineWidth = 8; c.lineCap = "round";
    c.beginPath(); c.moveTo(d.x + spread, wickMid - wickHalf + lift); c.lineTo(d.x + spread, wickMid + wickHalf + lift); c.stroke();
    const fill = c.createLinearGradient(0, d.body[0], 0, d.body[1]);
    fill.addColorStop(0, d.c[0]); fill.addColorStop(1, d.c[1]);
    c.fillStyle = fill;
    c.fillRect(d.x - 21 + spread, mid - half + lift, 42, half * 2);
    c.strokeRect(d.x - 21 + spread, mid - half + lift, 42, half * 2);
    const pop = (1 - seg(t, d.at + 0.1, d.at + 0.5)) * g;
    if (pop > 0) glow(c, d.x, mid, 170, "190,240,255", 0.55 * pop);
  }
  c.restore();

  if (draw > 0) for (const side of [-1, 1] as const) {
    const solid = seg(t, 0.5, 0.85);
    doorPath(c, side, open);
    c.lineJoin = "round";
    if (solid > 0) { c.globalAlpha = solid; c.fillStyle = "#0a2647"; c.fill(); c.globalAlpha = 1; }
    c.setLineDash([2000 * draw, 2000]);
    c.strokeStyle = "#22c8f5"; c.lineWidth = 24; c.stroke();
    c.setLineDash([]);
    if (solid > 0) {
      const g = c.createLinearGradient(0, 280, 0, 752);
      g.addColorStop(0, "#0b4f94"); g.addColorStop(1, "#061f3d");
      doorPath(c, side, open, 33);
      c.globalAlpha = solid; c.fillStyle = g; c.fill();
      // light sweeping over the panel as it turns
      const sweep = seg(t, 0.7, 1.45);
      if (sweep > 0 && sweep < 1) {
        c.save(); c.clip();
        const x = side < 0 ? lerp(520, 120, sweep) : lerp(504, 904, sweep);
        const s = c.createLinearGradient(x - 90, 0, x + 90, 0);
        s.addColorStop(0, "rgba(140,230,255,0)"); s.addColorStop(0.5, "rgba(190,242,255,.55)"); s.addColorStop(1, "rgba(140,230,255,0)");
        c.fillStyle = s; c.fillRect(x - 90, 200, 180, 640);
        c.restore();
      }
      c.globalAlpha = 1;
    }
  }

  // 4. fly through: the doorway becomes a window onto the app
  if (fly > 0) {
    const a = seg(fly, 0.12, 0.5);
    c.globalCompositeOperation = opts.through ? "destination-out" : "source-over";
    c.fillStyle = opts.through ? `rgba(0,0,0,${a})` : `rgba(3,9,15,${a})`;
    const l = Math.max(224, lerp(508, 412, open) + 12), d = Math.min(300, 115 * open);
    // floor and ceiling open up with the zoom so the cut-out ends up covering the screen
    const grow = inCubic(fly) * 260;
    c.fillRect(l, 215 + d - grow, 1024 - l * 2, 597 - d * 2 + grow * 2);
    c.globalCompositeOperation = "source-over";
  }
  c.restore();

  // streaks thrown out when the doors open
  const burst = seg(t, 0.7, 1.55);
  if (burst > 0 && burst < 1) {
    c.lineCap = "round";
    for (let i = 0; i < 34; i++) {
      const ang = noise(i) * Math.PI * 2, reach = size * (0.55 + noise(i + 50) * 1.15);
      const r1 = size * 0.12 + reach * outExpo(burst), r0 = lerp(size * 0.12, r1, 0.72 + 0.28 * burst);
      c.strokeStyle = i % 5 === 0 ? `rgba(34,211,138,${(1 - burst) * 0.9})` : `rgba(140,228,255,${(1 - burst) * 0.85})`;
      c.lineWidth = Math.max(1, size * (0.004 + noise(i + 90) * 0.007));
      c.beginPath();
      c.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
      c.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
      c.stroke();
    }
  }

  // shock ring
  const ring = seg(t, 0.7, 1.35);
  if (ring > 0 && ring < 1) {
    c.strokeStyle = `rgba(120,225,255,${(1 - ring) * 0.55})`;
    c.lineWidth = size * 0.02 * (1 - ring) + 0.5;
    c.beginPath(); c.arc(cx, cy, size * (0.2 + outExpo(ring) * 1.1), 0, 7); c.stroke();
  }

  // 3. wordmark, letter by letter
  const leave = 1 - seg(fly, 0, 0.3);
  if (t > 1.2 && leave > 0) {
    const fs = size * 0.165, word = "Hidden Alpha", y = cy + size * 0.62;
    c.font = `600 ${fs}px ${font}`;
    c.textBaseline = "alphabetic"; c.textAlign = "left";
    const total = c.measureText(word).width;
    for (let i = 0; i < word.length; i++) {
      const p = outExpo(seg(t, 1.22 + i * 0.028, 1.75 + i * 0.028));
      if (p <= 0) continue;
      const x = cx - total / 2 + c.measureText(word.slice(0, i)).width;
      c.globalAlpha = p * leave;
      c.fillStyle = i < 7 ? "#eaf4fb" : "#22c8f5";
      c.fillText(word[i], x, y + (1 - p) * fs * 0.8 + fly * size * 0.5);
    }
    const p = outCubic(seg(t, 1.6, 2)), fs2 = Math.max(11, size * 0.058);
    c.font = `500 ${fs2}px ${font}`;
    c.textAlign = "center";
    c.globalAlpha = p * leave;
    c.fillStyle = "#93acbd";
    c.fillText("Seluruh pasar, satu layar.", cx, y + fs2 * 2.1 + (1 - p) * fs2);
    c.globalAlpha = 1;
  }
  if (!opts.through && fly > 0.6) { c.fillStyle = `rgba(3,9,15,${seg(fly, 0.6, 1)})`; c.fillRect(0, 0, w, h); }
}

/** Plays the film on `canvas`; resolves when finished or stopped. */
export function playSplash(canvas: HTMLCanvasElement, opts: SplashOptions, done: () => void): () => void {
  const c = canvas.getContext("2d");
  if (!c) { done(); return () => {}; }
  const fit = () => {
    const d = Math.min(window.devicePixelRatio || 1, 2), w = window.innerWidth, h = window.innerHeight;
    if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = Math.round(w * d); canvas.height = Math.round(h * d); }
    c.setTransform(d, 0, 0, d, 0, 0);
    return [w, h] as const;
  };
  let start = 0, last = 0, clock = 0, frame = 0, over = false;
  const finish = () => { if (over) return; over = true; cancelAnimationFrame(frame); done(); };
  const tick = (now: number) => {
    if (!start) start = last = now;
    // a slow frame (app booting) pauses the film instead of skipping over it
    clock += Math.min(now - last, 50) / 1000; last = now;
    // ...but never hold anyone longer than 6 seconds
    if (clock >= SPLASH_SECONDS || now - start > 6000) return finish();
    const [w, h] = fit();
    drawSplash(c, w, h, clock, opts);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return finish;
}
