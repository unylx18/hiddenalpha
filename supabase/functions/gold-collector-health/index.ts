// A scoped collector heartbeat only. It cannot create signals, change user data,
// execute trades, or accept provider prices. JWT gateway auth is replaced by the
// 256-bit collector credential checked against its server-only stored hash.
const headers={"Content-Type":"application/json","Cache-Control":"no-store"};
const respond=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers});
const collector="xauusd-singleton-v1";
const validSessions=new Set(["ready","disconnected","new","handshake","subscribe","closed","disabled"]);
const integer=(n:unknown)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<=100000000;
async function hash(value:string){
 const d=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value));
 return Array.from(new Uint8Array(d),x=>x.toString(16).padStart(2,"0")).join("");
}
function equal(a:string,b:string){
 if(a.length!==b.length)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
function validate(x:unknown,now:number){
 if(!x||typeof x!=="object"||Array.isArray(x))throw Error("invalid");
 const p=x as Record<string,unknown>;
 if(p.collector!==collector||typeof p.session!=="string"||!validSessions.has(p.session)||p.publishing!==false)throw Error("invalid");
 const observed=typeof p.observed_at==="string"?Date.parse(p.observed_at):NaN;
 if(!Number.isFinite(observed)||Math.abs(now-observed)>180000)throw Error("invalid");
 const out:Record<string,unknown>={observed_at:new Date(observed).toISOString(),session:p.session};
 for(const k of ["last_tick_at","m1_close","m5_close","h1_close","h4_close"]){
  if(p[k]===null){out[k]=null;continue;}
  const t=typeof p[k]==="string"?Date.parse(p[k] as string):NaN;
  if(!Number.isFinite(t)||t>observed+2000||t<0)throw Error("invalid");
  out[k]=new Date(t).toISOString();
 }
 for(const k of ["replayed","h1_bars","h4_bars","d1_bars","blocked"]){if(!integer(p[k]))throw Error("invalid");out[k]=p[k];}
 return out;
}
Deno.serve(async(req)=>{
 if(req.method!=="POST")return respond(405,{ok:false});
 const match=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.get("authorization")??"");
 if(!match)return respond(401,{ok:false});
 const url=Deno.env.get("SUPABASE_URL"),key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
 if(!url||!key)return respond(503,{ok:false});
 const dbHeaders={apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"};
 try{
  const kr=await fetch(url+"/rest/v1/ha_gold_ingress_key?collector=eq."+collector+"&select=token_hash",{headers:dbHeaders,signal:AbortSignal.timeout(5000)});
  if(!kr.ok)return respond(503,{ok:false});
  const keys=await kr.json();
  const expected=keys[0]?.token_hash;
  if(typeof expected!=="string"||!equal(await hash(match[1]),expected))return respond(401,{ok:false});
  const declared=Number(req.headers.get("content-length")??"0");
  if(!Number.isFinite(declared)||declared>8192)return respond(413,{ok:false});
  const raw=await req.text();if(raw.length>8192)return respond(413,{ok:false});
  let payload;try{payload=validate(JSON.parse(raw),Date.now());}catch{return respond(400,{ok:false});}
  const result=await fetch(url+"/rest/v1/rpc/ha_gold_record_health",{method:"POST",headers:dbHeaders,body:JSON.stringify({p:payload}),signal:AbortSignal.timeout(5000)});
  if(!result.ok)return respond(503,{ok:false});
  return respond(200,{ok:true});
 }catch{return respond(503,{ok:false});}
});
