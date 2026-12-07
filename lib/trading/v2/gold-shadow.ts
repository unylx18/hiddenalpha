/** XAUUSD only. Frozen V5 H1/H4 strategy logic. Research/shadow only, no broker writes. */
export type GoldBar = { at: number; open: number; high: number; low: number; close: number }; // UTC close timestamp ms
export type GoldFrame = 60 | 240 | 1440;
export type GoldStrategy = '60m/wide_pullback' | '240m/wide_pullback' | '240m/vol_expansion';
export type GoldCandidate = { strategy: GoldStrategy; at: number; side: 'LONG'|'SHORT'; risk: number; rr: 2 };
type Features = GoldBar & { atr: number; ema20: number; ema50: number; strength: number; up: boolean; dn: boolean; hi20: number; lo20: number; vol: number; contiguous: boolean };
const MIN=60_000;
function features(bars: readonly GoldBar[], n: GoldFrame): Features[] {
  let atr=NaN, ema20=NaN, ema50=NaN;
  const rows:Features[]=[];
  for (let i=0;i<bars.length;i++) {
    const b=bars[i], prev=bars[i-1];
    if(![b.at,b.open,b.high,b.low,b.close].every(Number.isFinite)||!Number.isSafeInteger(b.at)||b.at%(n*MIN)!==0||b.low<=0||b.high<Math.max(b.open,b.close)||b.low>Math.min(b.open,b.close)||(prev&&b.at<=prev.at)) throw Error('Invalid or unsorted completed bars');
    const tr=prev?Math.max(b.high-b.low,Math.abs(b.high-prev.close),Math.abs(b.low-prev.close)):b.high-b.low;
    atr=i===0?tr:atr*(13/14)+tr/14;
    ema20=i===0?b.close:ema20*(19/21)+b.close*(2/21);
    ema50=i===0?b.close:ema50*(49/51)+b.close*(2/51);
    const aa=i>=13?atr:NaN, e20=i>=19?ema20:NaN, e50=i>=49?ema50:NaN;
    const prev60=rows.slice(Math.max(0,i-60)).map(r=>r.atr);
    let median=NaN;
    if(prev60.length===60&&prev60.every(Number.isFinite)){prev60.sort((a,b)=>a-b);median=(prev60[29]+prev60[30])/2;}
    const prev20=rows.slice(Math.max(0,i-20));
    const up=b.close>e20&&e20>e50&&e20>(rows[i-3]?.ema20??NaN),dn=b.close<e20&&e20<e50&&e20<(rows[i-3]?.ema20??NaN);
    rows.push({...b,atr:aa,ema20:e20,ema50:e50,strength:Math.abs(e20-e50)/aa,up,dn,hi20:prev20.length===20?Math.max(...prev20.map(r=>r.high)):NaN,lo20:prev20.length===20?Math.min(...prev20.map(r=>r.low)):NaN,vol:aa/median,contiguous:n===1440||i>=3&&b.at-bars[i-1].at===n*MIN&&bars[i-1].at-bars[i-2].at===n*MIN&&bars[i-2].at-bars[i-3].at===n*MIN});
  }
  return rows;
}
/** Evaluates only completed candles. HTF close must be <= decision timestamp. */
export function goldCandidates(frames: Readonly<Record<GoldFrame,readonly GoldBar[]>>, asOf:number): GoldCandidate[] {
  if(!Number.isFinite(asOf))throw Error('Invalid asOf');
  const f={60:features(frames[60].filter(x=>x.at<=asOf),60),240:features(frames[240].filter(x=>x.at<=asOf),240),1440:features(frames[1440].filter(x=>x.at<=asOf),1440)};
  const out:GoldCandidate[]=[];
  for(const n of [60,240] as const){
    const hn=n===60?240:1440; const higher=f[hn];let j=-1;
    for(const b of f[n]){
      while(j+1<higher.length&&higher[j+1].at<=b.at)j++;
      if(j<0||b.at-higher[j].at>2*hn*MIN||!b.contiguous||!(b.atr>0))continue;
      const h=higher[j];
      const pbUp=h.up&&b.low<=b.ema20&&b.close>b.ema20&&b.close>b.open&&b.ema20>b.ema50;
      const pbDn=h.dn&&b.high>=b.ema20&&b.close<b.ema20&&b.close<b.open&&b.ema20<b.ema50;
      if(pbUp!==pbDn)out.push({strategy:n===60?'60m/wide_pullback':'240m/wide_pullback',at:b.at,side:pbUp?'LONG':'SHORT',risk:2*b.atr,rr:2});
      if(n===240){const l=h.up&&b.close>b.hi20&&b.vol>=1.1,s=h.dn&&b.close<b.lo20&&b.vol>=1.1;if(l!==s)out.push({strategy:'240m/vol_expansion',at:b.at,side:l?'LONG':'SHORT',risk:2*b.atr,rr:2});}
    }
  }
  return out.sort((a,b)=>a.at-b.at||a.strategy.localeCompare(b.strategy));
}
/** V5 entry policy. Quote must be from the exact next M1 open, not prior close. Calendar gate is an extra forward-safety requirement. */
export function shadowEntry(c:GoldCandidate,q:{at:number;bid:number;ask:number},calendarAllowed:boolean,hasOpenPosition:boolean){
  if(!calendarAllowed)return {status:'blocked' as const,reason:'News calendar not cleared'};
  if(hasOpenPosition)return {status:'blocked' as const,reason:'Position already open'};
  if(q.at!==c.at||![q.bid,q.ask,c.risk].every(Number.isFinite)||q.bid<=0||q.ask<q.bid||c.risk<=0)return {status:'blocked' as const,reason:'Missing or invalid execution quote'};
  const d=new Date(q.at),minute=d.getUTCHours()*60+d.getUTCMinutes(),weekday=d.getUTCDay();
  if(weekday===0||weekday===6||minute<420||minute>=1080||(c.strategy.startsWith('240m/')&&weekday===5&&minute>=960))return {status:'blocked' as const,reason:'Outside V5 entry session'};
  if((q.ask-q.bid)/c.risk>.15)return {status:'blocked' as const,reason:'Spread exceeds 15% of initial risk'};
  const dir=c.side==='LONG'?1:-1,entry=(dir===1?q.ask:q.bid)+dir*.05;
  return {status:'shadow' as const,entry,stop:entry-dir*c.risk,target:entry+dir*2*c.risk,expiresAt:q.at+(c.strategy.startsWith('240m/')?240:60)*12*MIN,simulated:true as const};
}
