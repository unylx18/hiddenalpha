import { getAccount } from "@/lib/auth/account";
import { createAdminClient } from "@/lib/supabase/admin";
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
async function readLedger(admin:boolean){
 const state:Pick<GoldFeed,"runtime"|"collector"|"ledger"|"items"|"canProvision"|"tokenProvisioned">={runtime:null,collector:"unverified",ledger:"not_connected",items:[],canProvision:false,tokenProvisioned:false};
 if(!process.env.SUPABASE_SERVICE_ROLE_KEY)return state;
 state.ledger="unavailable";
 try{
  const db=createAdminClient();
  const [health,ledger,token]=await Promise.all([
   db.from("ha_gold_runtime_health").select("observed_at,received_at,session,last_tick_at,m1_close,h1_bars,h4_bars,d1_bars,replayed,blocked").eq("collector","xauusd-singleton-v1").maybeSingle(),
   db.from("ha_gold_trial_signals").select("id,symbol,strategy,side,status,signal_at,expires_at,entry,stop,target,net_r,closed_at,simulated").order("signal_at",{ascending:false}).limit(300),
   admin?db.from("ha_gold_ingress_key").select("collector").eq("collector","xauusd-singleton-v1").maybeSingle():Promise.resolve(null)
  ]);
  if(admin&&token&&!token.error){state.canProvision=true;state.tokenProvisioned=Boolean(token.data);}
  if(!health.error&&health.data){
   const h=health.data;const now=Date.now(),fresh=(v:string|null,age:number)=>v!==null&&Number.isFinite(Date.parse(v))&&now-Date.parse(v)<=age&&Date.parse(v)<=now+2000;
   state.runtime={observedAt:h.observed_at,lastTickAt:h.last_tick_at,m1Close:h.m1_close,h1Bars:h.h1_bars,h4Bars:h.h4_bars,d1Bars:h.d1_bars,replayed:h.replayed,blocked:h.blocked};
   state.collector=!fresh(h.received_at,180000)||!fresh(h.observed_at,180000)?"stale":h.session!=="ready"?"disconnected":fresh(h.last_tick_at,90000)&&fresh(h.m1_close,180000)?"connected":"stale";
  }
  if(!ledger.error){
   const rows=(ledger.data??[]).map(s=>({id:s.id,symbol:s.symbol,strategy:s.strategy,side:s.side,status:s.status,at:Date.parse(s.signal_at),expiresAt:Date.parse(s.expires_at),entry:Number(s.entry),stop:Number(s.stop),target:Number(s.target),netR:s.net_r===null?null:Number(s.net_r),closedAt:s.closed_at===null?null:Date.parse(s.closed_at),simulated:s.simulated}) as GoldTrialRow);
   if(rows.every(s=>s.symbol==="XAUUSD"&&Object.hasOwn(GOLD_STRATEGIES,s.strategy)&&s.simulated===true&&["LONG","SHORT"].includes(s.side)&&["OPEN","TARGET","STOPPED","EXPIRED","INDETERMINATE"].includes(s.status)&&[s.at,s.expiresAt,s.entry,s.stop,s.target].every(Number.isFinite)&&(s.netR===null||Number.isFinite(s.netR)))){state.items=rows;state.ledger="available";}
  }
 }catch{/* fail closed */}
 return state;
}
export async function GET(){
 const account=await getAccount();
 if(!account)return Response.json({success:false,error:"Authentication required"},{status:401,headers});
 if(!account.onboarded||!account.access.hasAccess)return Response.json({success:false,error:"Signal access required"},{status:403,headers});
 const [quote,calendar,state]=await Promise.all([request("/api/XAUUSD?allowStale=false"),request("/api/calendar?countries=US&importance=high&limit=100"),readLedger(account.isAdmin)]);
 const now=Date.now();
 const body:GoldFeed={success:true,checkedAt:new Date(now).toISOString(),provider:{...classifyGoldQuote(quote,now),...classifyGoldCalendar(calendar)},...state,calendarGate:"unverified",publishing:false};
 return Response.json(body,{headers});
}
