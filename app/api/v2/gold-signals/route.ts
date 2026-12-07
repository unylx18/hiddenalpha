import { getAccount } from "@/lib/auth/account";
import { classifyGoldQuote, classifyGoldCalendar, type GoldFeed } from "@/lib/trading/v2/gold-feed";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
async function request(path:string):Promise<unknown>{
  try {
    const r=await fetch("https://biquote.io"+path,{cache:"no-store",signal:AbortSignal.timeout(7000),headers:{Accept:"application/json"}});
    if(!r.ok)return null;
    const raw=await r.text();if(raw.length>3000000)return null;
    return JSON.parse(raw);
  }catch{return null;}
}
export async function GET(){
  const account=await getAccount();
  if(!account)return Response.json({success:false,error:"Authentication required"},{status:401,headers});
  if(!account.onboarded||!account.access.hasAccess)return Response.json({success:false,error:"Signal access required"},{status:403,headers});
  const [quote,calendar]=await Promise.all([request("/api/XAUUSD?allowStale=false"),request("/api/calendar?countries=US&importance=high&limit=100")]);
  const now=Date.now();
  // No external collector credentials are available yet. Never infer its state from
  // a successful REST probe. No synthetic rows or raw price redistribution.
  const body:GoldFeed={success:true,checkedAt:new Date(now).toISOString(),provider:{...classifyGoldQuote(quote,now),...classifyGoldCalendar(calendar)},collector:"unverified",calendarGate:"unverified",ledger:"not_connected",publishing:false,items:[]};
  return Response.json(body,{headers});
}
