/** Read-only research models. Never publish to the crypto signal feed. */
export const RESEARCH_INSTRUMENTS = [
  { symbol: "XAUUSD", provider: "XAU_USD", market: "gold", currencies: ["USD"], decimals: 3 },
  { symbol: "EURUSD", provider: "EUR_USD", market: "forex", currencies: ["EUR","USD"], decimals: 5 },
  { symbol: "GBPUSD", provider: "GBP_USD", market: "forex", currencies: ["GBP","USD"], decimals: 5 },
  { symbol: "USDJPY", provider: "USD_JPY", market: "forex", currencies: ["USD","JPY"], decimals: 3 },
] as const;
export type Instrument = typeof RESEARCH_INSTRUMENTS[number];
export type Candle = { at:number; open:number; high:number; low:number; close:number; spread:number };
export type Event = { id:string; at:string; currency:string; name:string; impact:1|2|3; actual:string|null; forecast:string|null; previous:string|null; tentative:boolean };
export type Calendar = { source:string; status:"available"|"partial"|"unavailable"; fetchedAt:string|null; events:Event[] };
export const BAR_MS = 15 * 60_000;
export const NEWS_WINDOW = 30 * 60_000;
const currency:Record<string,string> = {"united states":"USD","euro area":"EUR","united kingdom":"GBP","japan":"JPY","germany":"EUR","france":"EUR","italy":"EUR","spain":"EUR"};
const field=(v:unknown):string|null=>typeof v==="string"&&v.trim()?v.trim().slice(0,100):null;
export function parseCalendar(raw:unknown):Event[] {
  if(!Array.isArray(raw)) throw Error("Invalid calendar");
  const result=new Map<string,Event>();
  for(const row of raw) {
    if(!row||typeof row!=="object") throw Error("Invalid event");
    const c=currency[String(row.Country).toLowerCase()];
    if(!c) continue;
    const date=String(row.Date??"");
    const iso=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?$/.test(date)?date+"Z":date;
    const at=Date.parse(iso), importance=Number(row.Importance), name=field(row.Event), id=String(row.CalendarId??"");
    if(!Number.isFinite(at)||!name||!id||![1,2,3].includes(importance)) throw Error("Invalid calendar event");
    result.set(id,{id,at:new Date(at).toISOString(),currency:c,name,impact:importance as 1|2|3,actual:field(row.Actual),forecast:field(row.Forecast),previous:field(row.Previous),tentative:Number(row.DateSpan??0)!==0});
  }
  return [...result.values()].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
}
export function newsGate(instrument:Instrument, calendar:Calendar, now:number) {
  if(calendar.status!=="available"||!calendar.fetchedAt||!Number.isFinite(Date.parse(calendar.fetchedAt))||now-Date.parse(calendar.fetchedAt)>10*60_000||Date.parse(calendar.fetchedAt)>now) return {allowed:false,reason:"Calendar unavailable or stale"};
  const related=calendar.events.filter(e=>e.impact===3&&(instrument.currencies as readonly string[]).includes(e.currency));
  const event=related.find(e=>e.tentative ? new Date(e.at).toISOString().slice(0,10)===new Date(now).toISOString().slice(0,10) : Math.abs(Date.parse(e.at)-now)<=NEWS_WINDOW);
  return event?{allowed:false,reason:"High-impact event: "+event.name}:{allowed:true,reason:"Outside known high-impact windows"};
}
export function parseCandles(raw:unknown,now:number):Candle[] {
  if(!Array.isArray(raw)) throw Error("Invalid candles");
  const rows:Candle[]=[];
  for(const c of raw) {
    if(c?.complete!==true) continue;
    const at=Date.parse(c.time),open=Number(c.mid?.o),high=Number(c.mid?.h),low=Number(c.mid?.l),close=Number(c.mid?.c),bid=Number(c.bid?.c),ask=Number(c.ask?.c);
    if(!Number.isFinite(at)||at+BAR_MS>now||![open,high,low,close,bid,ask].every(v=>Number.isFinite(v)&&v>0)||low>Math.min(open,close)||high<Math.max(open,close)||ask<bid) continue;
    rows.push({at,open,high,low,close,spread:ask-bid});
  }
  return [...new Map(rows.map(c=>[c.at,c])).values()].sort((a,b)=>a.at-b.at);
}
export function researchSetup(rows:Candle[], now:number) {
  const last=rows.at(-1);
  if(!last||rows.length<51||now-last.at-BAR_MS>20*60_000||last.at+BAR_MS>now) return {status:"unavailable" as const, reason:"Insufficient or stale completed candles"};
  const recent=rows.slice(-51);
  if(recent.some((c,i)=>i>0&&c.at-recent[i-1].at!==BAR_MS)) return {status:"unavailable" as const,reason:"Candle gap / session break"};
  const previous=recent.slice(-21,-1);
  const high=Math.max(...previous.map(c=>c.high)),low=Math.min(...previous.map(c=>c.low));
  const sma=recent.slice(0,-1).reduce((sum,c)=>sum+c.close,0)/50;
  const atr=previous.slice(-14).reduce((sum,c,i,a)=>{const p=i?a[i-1].close:previous[previous.length-15].close;return sum+Math.max(c.high-c.low,Math.abs(c.high-p),Math.abs(c.low-p));},0)/14;
  const side=last.close>high&&last.close>sma?"LONG":last.close<low&&last.close<sma?"SHORT":null;
  if(!side||!(atr>0)) return {status:"no_setup" as const,reason:"No confirmed range breakout",at:new Date(last.at+BAR_MS).toISOString()};
  const risk=1.5*atr,dir=side==="LONG"?1:-1;
  if(last.spread/risk>0.15) return {status:"blocked" as const,reason:"Completed candle spread exceeds research threshold"};
  return {status:"candidate" as const,reason:"20-bar breakout + SMA50; unvalidated research hypothesis",side,entry:last.close,stop:last.close-dir*risk,target:last.close+dir*2*risk,spread:last.spread,at:new Date(last.at+BAR_MS).toISOString()};
}

/** Verified public schedule snapshot, dated 4 Dec 2026; never treated as live or complete.
 * BLS: https://www.bls.gov/schedule/2026/12_sched_list.htm
 * Fed: https://www.federalreserve.gov/newsevents/2026-december.htm
 * Impact tags are our research classifications, not agency ratings.
 */
export function officialScheduleSnapshot(now:number):Calendar {
  const entries: [string,string,string,1|2|3][]=[
    ["bls-nfp","2026-12-04T13:30:00Z","US Employment Situation (NFP)",3],
    ["bls-productivity","2026-12-08T13:30:00Z","US Productivity and Costs",2],
    ["fed-fomc","2026-12-09T19:00:00Z","FOMC Meeting / Rate Decision",3],
    ["fed-press","2026-12-09T19:30:00Z","FOMC Press Conference",3],
    ["bls-cpi","2026-12-10T13:30:00Z","US CPI",3],
    ["bls-earnings","2026-12-10T13:30:00Z","US Real Earnings",2],
    ["bls-ppi","2026-12-15T13:30:00Z","US PPI",3],
    ["bls-import","2026-12-17T13:30:00Z","US Import and Export Prices",2],
  ];
  const valid=now>=Date.parse("2026-12-04T00:00:00Z")&&now<Date.parse("2026-12-18T00:00:00Z");
  const events:Event[]=valid?entries.filter(([,at])=>Date.parse(at)>=now-86400_000&&Date.parse(at)<=now+7*86400_000).map(([id,at,name,impact])=>({id,at,currency:"USD",name,impact,actual:null,forecast:null,previous:null,tentative:false})):[];
  return {source:"BLS / Federal Reserve — snapshot 4 Dec 2026",status:events.length?"partial":"unavailable",fetchedAt:null,events};
}
