import { parseCalendar, parseCandles, RESEARCH_INSTRUMENTS, researchSetup, newsGate, officialScheduleSnapshot, type Calendar } from "@/lib/trading/v2/fx-research";
const MIN=60_000;
let calendarCache:Calendar|null=null;
let calendarFlight:Promise<Calendar>|null=null;
const unavailable=():Calendar=>officialScheduleSnapshot(Date.now());
async function loadCalendar():Promise<Calendar>{
  const key=process.env.TRADING_ECONOMICS_API_KEY;
  if(!key) return unavailable();
  const now=Date.now();
  const day=(t:number)=>new Date(t).toISOString().slice(0,10);
  const countries=["united states","euro area","united kingdom","japan","germany","france","italy","spain"].map(encodeURIComponent).join(",");
  const url=new URL("https://api.tradingeconomics.com/calendar/country/"+countries+"/"+day(now-86400_000)+"/"+day(now+7*86400_000));
  url.searchParams.set("c",key);url.searchParams.set("f","json");
  try{
    const res=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(8000)});
    if(!res.ok) return unavailable();
    const events=parseCalendar(await res.json());
    // A nonempty response is not proof of complete upstream coverage.
    return {source:"Trading Economics",status:["USD","EUR","GBP","JPY"].every(c=>events.some(e=>e.currency===c))?"available":"partial",fetchedAt:new Date().toISOString(),events};
  }catch{return unavailable();}
}
export async function getCalendar():Promise<Calendar>{
  if(calendarCache?.fetchedAt&&Date.now()-Date.parse(calendarCache.fetchedAt)<5*MIN)return calendarCache;
  if(!calendarFlight) calendarFlight=loadCalendar().then(c=>{calendarCache=c;return c;}).finally(()=>{calendarFlight=null;});
  return calendarFlight;
}
export async function scanResearch(calendar:Calendar){
  const token=process.env.OANDA_PRACTICE_TOKEN,account=process.env.OANDA_PRACTICE_ACCOUNT_ID;
  return Promise.all(RESEARCH_INSTRUMENTS.map(async instrument=>{
    const {symbol,market,decimals}=instrument;
    const base={symbol,market,decimals,provider:"OANDA Practice",mode:"research" as const};
    const gate=newsGate(instrument,calendar,Date.now());
    if(!token||!account)return {...base,status:"unavailable",reason:"OANDA Practice belum dikonfigurasi",gate};
    try{
      const url=new URL("https://api-fxpractice.oanda.com/v3/accounts/"+encodeURIComponent(account)+"/instruments/"+instrument.provider+"/candles");
      url.search=new URLSearchParams({price:"MBA",granularity:"M15",count:"120"}).toString();
      const res=await fetch(url,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!res.ok) return {...base,status:"unavailable",reason:"Data OANDA tidak tersedia",gate};
      const data=await res.json();
      if(data.instrument!==instrument.provider||data.granularity!=="M15")return {...base,status:"unavailable",reason:"Instrument / timeframe mismatch",gate};
      const now=Date.now();
      const setup=researchSetup(parseCandles(data.candles,now),now);
      const currentGate=newsGate(instrument,calendar,now);
      if(!currentGate.allowed&&setup.status==="candidate")return {...base,status:"blocked",reason:currentGate.reason,gate:currentGate};
      return {...base,...setup,gate:currentGate};
    }catch{return {...base,status:"unavailable",reason:"Data market tidak dapat diverifikasi",gate};}
  }));
}
