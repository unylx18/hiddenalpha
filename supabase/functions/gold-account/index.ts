// Narrow authenticated Gold account API. No service-role credential leaves Supabase.
const headers={"Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
const singleton="xauusd-singleton-v1";
Deno.serve(async(req)=>{
 if(req.method!=="POST")return reply(405,{success:false,error:"Method not allowed"});
 const authorization=req.headers.get("authorization")??"";
 if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization))return reply(401,{success:false,error:"Sign in required"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!anon||!key)return reply(503,{success:false,error:"Gold server unavailable"});
 const userHeaders={apikey:anon,Authorization:authorization,"Content-Type":"application/json"};
 const adminHeaders={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
 async function call(path:string,h:Record<string,string>,body?:unknown){
  const response=await fetch(url+path,{headers:h,method:body===undefined?"GET":"POST",body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(6000)});
  let data:unknown=null;try{data=await response.json();}catch{}
  return {ok:response.ok,status:response.status,data};
 }
 try{
  const auth=await call("/auth/v1/user",userHeaders);
  const u=auth.data as {id?:string;email_confirmed_at?:string;is_anonymous?:boolean}|null;
  if(!auth.ok||!u?.id||!/^[a-f0-9-]{36}$/i.test(u.id)||u.is_anonymous||!u.email_confirmed_at)return reply(401,{success:false,error:"Verified account required"});
  const [access,profile,admin]=await Promise.all([
   call("/rest/v1/rpc/ha_has_access",userHeaders,{}),
   call("/rest/v1/profiles?id=eq."+u.id+"&select=onboarded_at",userHeaders),
   call("/rest/v1/rpc/ha_is_admin",userHeaders,{})
  ]);
  if(!access.ok||!profile.ok||!admin.ok)return reply(503,{success:false,error:"Account authorization unavailable"});
  if(access.data!==true||!Array.isArray(profile.data)||!profile.data[0]?.onboarded_at)return reply(403,{success:false,error:"Active signal access required"});
  const isAdmin=admin.data===true;
  const raw=await req.text();if(raw.length>1024)return reply(413,{success:false,error:"Invalid request"});
  let body;try{body=JSON.parse(raw);}catch{return reply(400,{success:false,error:"Invalid request"});}
  if(body?.action==="provision-ledger"){
   if(!isAdmin)return reply(403,{success:false,error:"Admin access required"});
   if(body.confirm!=="START_GOLD_PAPER_TRIAL")return reply(400,{success:false,error:"Explicit confirmation required"});
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
   const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
   const provisioned=await call("/rest/v1/rpc/ha_gold_provision_ledger",adminHeaders,{p_hash:hash});
   if(!provisioned.ok||provisioned.data!==true)return reply(provisioned.ok?409:503,{success:false,error:provisioned.ok?"Ledger credential already provisioned":"Ledger provisioning failed"});
   return reply(200,{success:true,token});
  }
  if(body?.action==="provision"){
   if(!isAdmin)return reply(403,{success:false,error:"Admin access required"});
   if(body.confirm!=="CREATE_GOLD_COLLECTOR_TOKEN")return reply(400,{success:false,error:"Explicit confirmation required"});
   const token=Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,"0")).join("");
   const token_hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,"0")).join("");
   const inserted=await call("/rest/v1/ha_gold_ingress_key",adminHeaders,{collector:singleton,token_hash});
   if(!inserted.ok)return reply(inserted.status===409?409:503,{success:false,error:inserted.status===409?"A collector token already exists. Rotation must be performed separately.":"Token provisioning failed"});
   return reply(200,{success:true,token});
  }
  if(body?.action!=="read")return reply(400,{success:false,error:"Invalid action"});
  const [health,ledger,token,control]=await Promise.all([
   call("/rest/v1/ha_gold_runtime_health?collector=eq."+singleton+"&select=observed_at,received_at,session,last_tick_at,m1_close,h1_bars,h4_bars,d1_bars,replayed,blocked",adminHeaders),
   call("/rest/v1/ha_gold_trial_signals?select=id,symbol,strategy,side,status,signal_at,expires_at,entry,stop,target,net_r,closed_at,simulated,model,decision_at&order=signal_at.desc&limit=300",adminHeaders),
   isAdmin?call("/rest/v1/ha_gold_ingress_key?collector=eq."+singleton+"&select=collector",adminHeaders):Promise.resolve(null),
   call("/rest/v1/ha_gold_ledger_control?collector=eq."+singleton+"&select=enabled,trial_start,trial_end",adminHeaders)
  ]);
  if(!health.ok||!ledger.ok||!Array.isArray(health.data)||!Array.isArray(ledger.data))return reply(503,{success:false,error:"Gold database unavailable"});
  return reply(200,{success:true,health:health.data[0]??null,items:ledger.data,isAdmin,canProvision:isAdmin&&token?.ok===true,tokenProvisioned:isAdmin&&Array.isArray(token?.data)&&token.data.length>0,trialControl:control.ok&&Array.isArray(control.data)?control.data[0]??null:null});
 }catch{return reply(503,{success:false,error:"Gold server unavailable"});}
});
