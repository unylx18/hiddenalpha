// Bounded, sequential delivery. Persisted queue entries are removed only after
// acknowledged success. Permanent rejection blocks admissions rather than hiding losses.
export function ledgerPayload(p){
 if(!["gold-forward-conservative-v1","gold-native-mid-paper-v1"].includes(p?.model)||p.simulated!==true)throw Error("Not a Gold simulation");
 return {id:p.id,symbol:p.symbol,strategy:p.strategy,side:p.side,status:p.status,at:p.at,expiresAt:p.expiresAt,entry:p.entry,stop:p.stop,target:p.target,netR:p.netR??null,closedAt:p.closedAt??null,simulated:true,model:p.model,decisionAt:p.decisionAt??p.at};
}
export function createGoldLedgerOutbox({peek,ack,send,token,maxBatch=8}){
 if(!Number.isInteger(maxBatch)||maxBatch<1||maxBatch>20)throw Error("Invalid outbox batch");
 let busy=false,fault=null;
 const configured=()=>typeof token==="string"&&/^[a-f0-9]{64}$/.test(token);
 async function flush(){
  if(busy||fault||!configured())return;
  busy=true;
  try{
   for(let i=0;i<maxBatch;i++){
    const row=peek();if(!row)break;
    let r;try{r=await send(row.payload,token);}catch{return;}
    if(r.status>=500||r.status===429)return;
    if(r.status!==200){fault="ledger_rejected_"+r.status;return;}
    let result;try{result=await r.json();}catch{return;}
    if(result?.ok!==true||!["opened","closed","duplicate"].includes(result.outcome)){fault="ledger_invalid_ack";return;}
    ack(row.seq);
   }
  }finally{busy=false;}
 }
 return {flush,canAdmit:()=>configured()&&!busy&&!fault&&!peek(),status:()=>({configured:configured(),pending:Boolean(peek()),busy,fault})};
}
