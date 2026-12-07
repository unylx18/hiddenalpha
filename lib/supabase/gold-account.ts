import "server-only";
import { createClient } from "@/lib/supabase/server";

// Only the signed-in user's access token is forwarded; the Edge Function
// independently verifies identity, subscription and admin status.
export async function goldAccountRequest(body: {action:"read"}|{action:"provision"|"provision-ledger";confirm:string}) {
 const supabase=await createClient();
 const {data:{session}}=await supabase.auth.getSession();
 if(!session?.access_token)return {ok:false,status:401,body:{success:false,error:"Sign in required"}};
 try{
  const res=await fetch(process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/$/,"")+"/functions/v1/gold-account",{
   method:"POST",cache:"no-store",signal:AbortSignal.timeout(20000),
   headers:{apikey:process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,Authorization:"Bearer "+session.access_token,"Content-Type":"application/json"},
   body:JSON.stringify(body)
  });
  const data=await res.json().catch(()=>null);
  return {ok:res.ok&&data?.success===true,status:res.ok&&data?.success!==true?502:res.status,body:data??{success:false,error:"Gold server unavailable"}};
 }catch{return {ok:false,status:503,body:{success:false,error:"Gold server unavailable"}};}
}
