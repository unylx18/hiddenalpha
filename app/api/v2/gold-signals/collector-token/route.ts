import {randomBytes,createHash} from "node:crypto";
import {getAccount} from "@/lib/auth/account";
import {createAdminClient} from "@/lib/supabase/admin";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
export async function POST(req:Request){
 const origin=req.headers.get("origin");
 if(!origin||origin!==new URL(req.url).origin)return reply({success:false,error:"Same-origin request required"},403);
 const account=await getAccount();
 if(!account?.isAdmin||!account.onboarded||!account.access.hasAccess)return reply({success:false,error:"Admin access required"},403);
 let body;try{body=await req.json();}catch{return reply({success:false,error:"Invalid request"},400);}
 if(body?.confirm!=="CREATE_GOLD_COLLECTOR_TOKEN")return reply({success:false,error:"Explicit confirmation required"},400);
 try{
  const db=createAdminClient();
  const token=randomBytes(32).toString("hex"),token_hash=createHash("sha256").update(token).digest("hex");
  const {error}=await db.from("ha_gold_ingress_key").insert({collector:"xauusd-singleton-v1",token_hash});
  if(error)return reply({success:false,error:error.code==="23505"?"A collector token already exists. Rotation must be performed separately.":"Token provisioning failed"},error.code==="23505"?409:503);
  return reply({success:true,token});
 }catch{return reply({success:false,error:"Server credential unavailable"},503);}
}
