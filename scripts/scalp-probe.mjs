import { simulate, stats } from "./research-gold.mjs";
const T = (tR, maxBars) => ({ kind: "target", tR, maxBars });
const from = Date.UTC(2026, 2, 9, 3), to = Date.now();
const V = [];
for (const tf of [1, 5, 15]) for (const tR of [0.25, 0.5, 1]) for (const stopAtr of [1, 2, 3]) {
  V.push({ id: `M${tf}-pull t${tR} s${stopAtr}`, tf, htf: tf === 1 ? 15 : tf === 5 ? 60 : 240, fam: "pullback", p: { rsiLo: 10, k: 0.2, stopAtr, valid: 3, exit: T(tR, 48) } });
  V.push({ id: `M${tf}-fade t${tR} s${stopAtr}`, tf, fam: "donchian", p: null, skip: true });
}
for (const v of V.filter(v => !v.skip)) {
  const s = stats(simulate(v, "XAUUSDT", from, to));
  console.log(`${v.id.padEnd(22)} n=${s.n} perDay=${(s.perWeek / 7).toFixed(1)} WR=${s.wr}% avgR=${s.avg} PF=${s.pf}`);
}
