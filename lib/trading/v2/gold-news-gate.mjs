// Gold-only scheduled USD news gate. A reachable endpoint is not proof of coverage.
// Explicit, time-limited review is required; unknown schedules fail closed.
const MIN=60000,DAY=86400000;
const exactTime=v=>typeof v==="string"&&/(?:Z|[+-]\d{2}:\d{2})$/.test(v)?Date.parse(v):NaN;
const safeTime=v=>Number.isSafeInteger(v)&&v>=0;
const modes=new Set(["exact","date","notime","tentative"]);
export function goldCalendarWindow(now){
 if(!safeTime(now))throw Error("Invalid clock");
 const start=Math.floor(now/DAY)*DAY-DAY,end=Math.floor(now/DAY)*DAY+8*DAY;
 return {from:start,to:end,limit:500};
}
export function normalizeGoldCalendar(data,window,checkedAt){
 if(!safeTime(checkedAt)||!safeTime(window?.from)||!safeTime(window?.to)||window.from>=window.to||window.limit!==500||!Array.isArray(data)||!data.length||data.length>=window.limit)throw Error("Unverified calendar coverage");
 const ids=new Set(),events=[];
 for(const x of data){
  const at=exactTime(x?.time);
  if(x?.countryCode!=="US"||x.currency!=="USD"||x.importance!=="high"||typeof x.id!=="string"||!x.id||ids.has(x.id)||typeof x.name!=="string"||!x.name||!modes.has(x.timeMode)||!Number.isFinite(at)||at<window.from||at>=window.to)throw Error("Invalid calendar event");
  ids.add(x.id);events.push({id:x.id,name:x.name,at,mode:x.timeMode});
 }
 return {checkedAt,from:window.from,to:window.to,events:events.sort((a,b)=>a.at-b.at)};
}
export function goldNewsGate(snapshot,review,now){
 const blocked=reason=>({verified:false,allowed:false,checkedAt:snapshot?.checkedAt??0,validUntil:0,reason});
 if(!safeTime(now)||!snapshot||!safeTime(snapshot.checkedAt)||snapshot.checkedAt>now||now-snapshot.checkedAt>5*MIN)return blocked("Calendar stale or unavailable");
 if(!review||review.approved!==true||!safeTime(review.reviewedAt)||!safeTime(review.validUntil)||review.reviewedAt>now||review.validUntil<now||review.validUntil-review.reviewedAt>7*DAY||!Array.isArray(review.required)||!review.required.length)return blocked("Coverage review unavailable");
 if(snapshot.from>now-DAY||snapshot.to<now+DAY)return blocked("Calendar window incomplete");
 for(const a of review.required){
  if(!safeTime(a.at)||typeof a.namePattern!=="string"||!a.namePattern||a.at<snapshot.from||a.at>=snapshot.to)return blocked("Coverage anchor outside window");
  // Match verified official release time and literal event-name substring.
  if(!snapshot.events.some(e=>e.mode==="exact"&&Math.abs(e.at-a.at)<=MIN&&e.name.toLowerCase().includes(a.namePattern.toLowerCase())))return blocked("Official release missing or changed");
 }
 const until=Math.min(snapshot.checkedAt+5*MIN,review.validUntil);
 const day=Math.floor(now/DAY);
 for(const e of snapshot.events){
  // Non-exact time can be a placeholder. Block its UTC date and adjacent dates
  // to avoid assuming the provider's placeholder timezone.
  if(e.mode!=="exact"&&Math.abs(Math.floor(e.at/DAY)-day)<=1)return {verified:true,allowed:false,checkedAt:snapshot.checkedAt,validUntil:until,reason:"Uncertain event time"};
  if(e.mode==="exact"&&Math.abs(e.at-now)<=30*MIN)return {verified:true,allowed:false,checkedAt:snapshot.checkedAt,validUntil:until,reason:"High-impact USD event"};
 }
 // Official blackout intervals cover events without independently verified clocks,
 // such as a multi-day FOMC meeting. This is a forward-only conservative rule.
 for(const b of review.blackouts??[]){
  if(!safeTime(b.from)||!safeTime(b.to)||b.from>=b.to)return blocked("Invalid official blackout");
  if(now>=b.from&&now<b.to)return {verified:true,allowed:false,checkedAt:snapshot.checkedAt,validUntil:until,reason:"Official blackout"};
 }
 return {verified:true,allowed:true,checkedAt:snapshot.checkedAt,validUntil:until,reason:"Scheduled event gate cleared"};
}
export async function fetchGoldCalendar(now=Date.now(),fetcher=fetch){
 const window=goldCalendarWindow(now);
 const query=new URLSearchParams({countries:"US",importance:"high",from:new Date(window.from).toISOString(),to:new Date(window.to).toISOString(),limit:"500"});
 const r=await fetcher("https://biquote.io/api/calendar?"+query,{signal:AbortSignal.timeout(7000),headers:{Accept:"application/json"},cache:"no-store"});
 if(!r.ok)throw Error("Calendar request failed");
 const raw=await r.text();if(raw.length>2000000)throw Error("Calendar response too large");
 return normalizeGoldCalendar(JSON.parse(raw),window,now);
}
