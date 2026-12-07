// Dedicated simulated-ledger ingress. Never accept the heartbeat credential.
const headers={"Content-Type":"application/json","Cache-Control":"no-store"};
const res=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
const strategies=new Set(["1m/h1_pullback_reclaim/ny_utc/extended","5m/trend_two_bar_rejection/ny_utc/extended","60m/wide_pullback","240m/wide_pullback","240m/vol_expansion"]);
const statuses=new Set(["OPEN","TARGET","STOPPED","EXPIRED","INDETERMINATE"]);
const num=(n:unknown):n is number=>typeof n==="number"&&Number.isFinite(n);
const time=(x:unknown):x is number=>typeof x==="number"&&Number.isSafeInteger(x)&&x>0&&x<8640000000000000;
const iso=(n:number)=>new Date(n).toISOString();
async function hash(s:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,"0")).join("");}
function equal(a:string,b:string){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
function validate(x:unknown,now:number){
 if(!x||typeof x!=="object"||Array.isArray(x))throw Error("invalid");
 const p=x as Record<string,unknown>;
 const {id,symbol,strategy,side,status,at,expiresAt,entry,stop,target,netR,closedAt,simulated,model,decisionAt}=p;
 if(symbol!=="XAUUSD"||typeof strategy!=="string"||!strategies.has(strategy)||typeof status!=="string"||!statuses.has(status)||!(side==="LONG"||side==="SHORT")||simulated!==true||model!=="gold-native-mid-paper-v1"||!time(at)||at%60000!==0||at>now+2000||id!==strategy+":"+at||!time(expiresAt)||expiresAt<=at||expiresAt-at>48*3600000||expiresAt%60000!==0||!num(entry)||!num(stop)||!num(target)||Math.min(entry,stop,target)<=0||Math.max(entry,stop,target)>1000000)throw Error("invalid");
 const frame=strategy.startsWith("60m/")?60:strategy.startsWith("240m/")?240:0;
 if(!frame||!time(decisionAt)||decisionAt%(frame*60000)!==0||at<=decisionAt||at-decisionAt>180000)throw Error("native decision");
 const dir=side==="LONG"?1:-1,risk=dir*(entry-stop),rr=strategy.startsWith("1m/")||strategy.startsWith("5m/")?3:2;
 if(!(risk>0)||Math.abs(dir*(target-entry)-rr*risk)>1e-7)throw Error("risk");
 if(status==="OPEN"){if(netR!==null||closedAt!==null)throw Error("open");}
 else if(!time(closedAt)||closedAt<at||closedAt>now+2000|| (status==="INDETERMINATE"?netR!==null:!num(netR)))throw Error("terminal");
 if(num(netR)&&(Math.abs(netR)>100000||status==="TARGET"&&netR>rr+1e-7||status==="STOPPED"&&netR>=0))throw Error("outcome");
 return {id,symbol,strategy,side,status,signal_at:iso(at),expires_at:iso(expiresAt),entry,stop,target,net_r:netR,closed_at:closedAt===null?null:iso(closedAt as number),simulated:true,model,decision_at:iso(decisionAt)};
}
Deno.serve(async req=>{
 if(req.method!=="POST")return res(405,{ok:false});
 const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("authorization")??"");
 if(!match)return res(401,{ok:false});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");if(!url||!key)return res(503,{ok:false});
 const h={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
 try{
  const r=await fetch(url+"/rest/v1/ha_gold_ledger_control?collector=eq.xauusd-singleton-v1&select=token_hash,enabled,trial_start,trial_end",{headers:h,signal:AbortSignal.timeout(5000)});
  if(!r.ok)return res(503,{ok:false});
  const row=(await r.json())[0],expected=row?.token_hash;
  if(typeof expected!=="string"||!equal(await hash(match[1]),expected))return res(401,{ok:false});
  const length=Number(req.headers.get("content-length")??0);if(!Number.isFinite(length)||length>8192)return res(413,{ok:false});
  const raw=await req.text();if(raw.length>8192)return res(413,{ok:false});
  let p;try{const parsed=JSON.parse(raw);if(parsed?.action==="status"){const now=Date.now(),start=Date.parse(row.trial_start??""),end=Date.parse(row.trial_end??"");return res(200,{ok:true,enabled:row.enabled===true&&start<=now&&now<end,trialStart:row.trial_start,trialEnd:row.trial_end});}p=validate(parsed,Date.now());}catch{return res(400,{ok:false});}
  const w=await fetch(url+"/rest/v1/rpc/ha_gold_record_trial",{method:"POST",headers:h,body:JSON.stringify({p}),signal:AbortSignal.timeout(5000)});
  if(!w.ok)return res(503,{ok:false});
  const outcome=await w.json();
  if(["opened","closed","duplicate"].includes(outcome))return res(200,{ok:true,outcome});
  if(["disabled","stale_open","missing_open","exposure_conflict","conflict","invalid"].includes(outcome))return res(409,{ok:false,outcome});
  return res(503,{ok:false});
 }catch{return res(503,{ok:false});}
});
