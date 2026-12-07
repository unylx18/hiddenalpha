// A scheduled heartbeat must still report collector maintenance failure.
const iso=n=>typeof n==="number"&&Number.isFinite(n)&&n>0?new Date(n).toISOString():null;
const integer=n=>Number.isSafeInteger(n)&&n>=0&&n<=100000000?n:0;
const sessions=new Set(["ready","disconnected","new","handshake","subscribe","closed","disabled"]);
export function goldHeartbeat(state,now){
 if(!Number.isSafeInteger(now)||now<=0)throw Error("Invalid clock");
 const latest=n=>iso(state?.latest?.find(x=>x.minutes===n)?.lastEnd);
 const observer=state?.forwardObserver??{};
 const session=!state?"disconnected":state.enabled===false?"disabled":sessions.has(state.session)?state.session:"disconnected";
 return {collector:"xauusd-singleton-v1",observed_at:new Date(now).toISOString(),session,last_tick_at:iso(state?.lastTickAt),m1_close:latest(1),m5_close:latest(5),h1_close:latest(60),h4_close:latest(240),replayed:integer(observer.replayed),h1_bars:integer(observer.h1Bars),h4_bars:integer(observer.h4Bars),d1_bars:integer(observer.d1Bars),blocked:integer(observer.blocked),publishing:false};
}
export async function runGoldScheduled({maintain,send,token,now=Date.now,report=()=>{}}){
 const paired=typeof token==="string"&&/^[a-f0-9]{64}$/.test(token);
 let state=null,maintenanceOk=false;
 try{state=await maintain();if(!state||typeof state!=="object"||typeof state.enabled!=="boolean")throw Error("Invalid maintenance response");maintenanceOk=true;report("gold-collector",state);}
 catch{state=null;report("gold-collector",{ok:false,reason:"maintenance_failed"});}
 if(!paired){report("gold-heartbeat",{ok:false,status:"missing_or_invalid_secret"});return {maintenanceOk,heartbeatOk:false};}
 try{
  const result=await send(goldHeartbeat(state,now()),token);
  report("gold-heartbeat",{ok:result.ok,status:result.status});
  return {maintenanceOk,heartbeatOk:result.ok};
 }catch{report("gold-heartbeat",{ok:false,status:"network_error"});return {maintenanceOk,heartbeatOk:false};}
}
