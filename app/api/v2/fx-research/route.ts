import { getCalendar, scanResearch } from "@/lib/market-data/fx-research-provider";
export const dynamic="force-dynamic";
export const runtime="nodejs";
let cache:{at:number;value:unknown}|null=null;
let inflight:Promise<unknown>|null=null;
export async function GET(){
  if(cache&&Date.now()-cache.at<60_000)return Response.json(cache.value,{headers:{"Cache-Control":"private, no-store"}});
  if(!inflight)inflight=(async()=>{const calendar=await getCalendar();const setups=await scanResearch(calendar);const value={calendar,setups,asOf:new Date().toISOString(),mode:"research"};cache={at:Date.now(),value};return value;})().finally(()=>{inflight=null;});
  return Response.json(await inflight,{headers:{"Cache-Control":"private, no-store"}});
}
