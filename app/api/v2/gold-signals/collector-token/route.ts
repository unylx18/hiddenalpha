import {getAccount} from "@/lib/auth/account";
import {goldAccountRequest} from "@/lib/supabase/gold-account";
export const runtime="nodejs";
const headers={"Cache-Control":"no-store"};
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers});
export async function POST(req:Request){
 const origin=req.headers.get("origin");
 if(!origin||origin!==new URL(req.url).origin)return reply({success:false,error:"Same-origin request required"},403);
 const account=await getAccount();
 if(!account?.isAdmin||!account.onboarded||!account.access.hasAccess)return reply({success:false,error:"Admin access required"},403);
 let body;try{body=await req.json();}catch{return reply({success:false,error:"Invalid request"},400);}
 if(body?.confirm!=="CREATE_GOLD_COLLECTOR_TOKEN"&&body?.confirm!=="START_GOLD_PAPER_TRIAL")return reply({success:false,error:"Explicit confirmation required"},400);
 const result=await goldAccountRequest({action:body.confirm==="START_GOLD_PAPER_TRIAL"?"provision-ledger":"provision",confirm:body.confirm});
 if(!result.ok)return reply({success:false,error:typeof result.body?.error==="string"?result.body.error:"Token provisioning failed"},result.status);
 if(typeof result.body?.token!=="string"||!/^[a-f0-9]{64}$/.test(result.body.token))return reply({success:false,error:"Invalid token response"},502);
 return reply({success:true,token:result.body.token});
}
