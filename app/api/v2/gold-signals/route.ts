import { getAccount } from "@/lib/auth/account";
import { goldAccountRequest } from "@/lib/supabase/gold-account";
import { classifyGoldQuote, classifyGoldCalendar, GOLD_STRATEGIES, type GoldFeed, type GoldTrialRow } from "@/lib/trading/v2/gold-feed";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
async function request(path:string):Promise<unknown>{
 try{
  const r=await fetch("https://biquote.io"+path,{cache:"no-store",signal:AbortSignal.timeout(7000),headers:{Accept:"application/json"}});
  if(!r.ok)return null;
  const raw=await r.text();if(raw.length>3000000)return null;return JSON.parse(raw);
 }catch{return null;}
}
async function readLedger(){
 const state:Pick<GoldFeed,"runtime"|"collector"|"ledger"|"items"|"canProvision"|"tokenProvisioned"|"trialControl">={runtime:null,collector:"unverified",ledger:"not_connected",items:[],canProvision:false,tokenProvisioned:false};
 
 state.ledger="unavailable";
 try{
  const result=await goldAccountRequest({action:"read"});
  if(!result.ok)return state;
  const data=result.body;
  state.canProvision=data.canProvision===true;
  state.tokenProvisioned=data.tokenProvisioned===true;
  if(data.trialControl)state.trialControl={enabled:data.trialControl.enabled===true,trialStart:data.trialControl.trial_start??null,trialEnd:data.trialControl.trial_end??null};
  if(data.health){
   const h=data.health;const now=Date.now(),fresh=(v:string|null,age:number)=>v!==null&&Number.isFinite(Date.parse(v))&&now-Date.parse(v)<=age&&Date.parse(v)<=now+2000;
   state.runtime={observedAt:h.observed_at,lastTickAt:h.last_tick_at,m1Close:h.m1_close,h1Bars:h.h1_bars,h4Bars:h.h4_bars,d1Bars:h.d1_bars,replayed:h.replayed,blocked:h.blocked};
   state.collector=!fresh(h.received_at,180000)||!fresh(h.observed_at,180000)?"stale":h.session!=="ready"?"disconnected":fresh(h.last_tick_at,90000)&&fresh(h.m1_close,180000)?"connected":"stale";
  }
  if(Array.isArray(data.items)){
   const rows=(data.items as Record<string,unknown>[]).map(s=>({id:s.id,symbol:s.symbol,strategy:s.strategy,side:s.side,status:s.status,at:Date.parse(String(s.signal_at)),expiresAt:Date.parse(String(s.expires_at)),entry:Number(s.entry),stop:Number(s.stop),target:Number(s.target),netR:s.net_r===null?null:Number(s.net_r),closedAt:s.closed_at===null?null:Date.parse(String(s.closed_at)),simulated:s.simulated,model:s.model,decisionAt:s.decision_at?Date.parse(String(s.decision_at)):undefined}) as GoldTrialRow);
   if(rows.every(s=>s.symbol==="XAUUSD"&&Object.hasOwn(GOLD_STRATEGIES,s.strategy)&&s.simulated===true&&["LONG","SHORT"].includes(s.side)&&["OPEN","TARGET","STOPPED","EXPIRED","INDETERMINATE"].includes(s.status)&&[s.at,s.expiresAt,s.entry,s.stop,s.target].every(Number.isFinite)&&(s.netR===null||Number.isFinite(s.netR)))){state.items=rows;state.ledger="available";}
  }
 }catch{/* fail closed */}
 return state;
}
export async function GET(){
 const account=await getAccount();
 if(!account)return Response.json({success:false,error:"Authentication required"},{status:401,headers});
 if(!account.onboarded||!account.access.hasAccess)return Response.json({success:false,error:"Signal access required"},{status:403,headers});
 const [quote,calendar,state]=await Promise.all([request("/api/XAUUSD?allowStale=false"),request("/api/calendar?countries=US&importance=high&limit=100"),readLedger()]);
 const now=Date.now();
 const body:GoldFeed={success:true,checkedAt:new Date(now).toISOString(),provider:{...classifyGoldQuote(quote,now),...classifyGoldCalendar(calendar)},...state,calendarGate:"unverified",publishing:false};
 return Response.json(body,{headers});
}
