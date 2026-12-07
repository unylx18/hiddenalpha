// Minimal SignalR JSON protocol, no external dependency.
// Used by Cloudflare's native WebSocket and by the Node verification runner.
const RS="\u001e";
export const GOLD_HUB_URL="wss://biquote.io/hubs/tick";
export function createGoldSignalRSession({send,onTick,onFault}){
  let stage="new",buffer="",lastFrameAt=0;
  const emit=x=>send(JSON.stringify(x)+RS);
  function fail(reason){
    if(stage==="closed")return;
    stage="closed";buffer="";onFault(reason);
  }
  function start(now=Date.now()){
    if(stage!=="new")throw new Error("session already started");
    stage="handshake";lastFrameAt=now;emit({protocol:"json",version:1});
  }
  function receive(data,now=Date.now()){
    if(stage==="closed"||stage==="new")return;
    if(typeof data!=="string"||buffer.length+data.length>262144){fail("invalid frame");return;}
    buffer+=data;let end;
    try{
      while((end=buffer.indexOf(RS))>=0){
        const frame=buffer.slice(0,end);buffer=buffer.slice(end+1);
        if(!frame)continue;
        const msg=JSON.parse(frame);
        if(!msg||typeof msg!=="object"||Array.isArray(msg)){fail("invalid message");return;}
        lastFrameAt=now;
        if(stage==="handshake"){
          if(msg.error||Object.keys(msg).length!==0){fail("handshake rejected");return;}
          stage="subscribe";emit({type:1,invocationId:"1",target:"Subscribe",arguments:[["XAUUSD"]]});
          continue;
        }
        if(msg.type===7){fail("hub closed");return;}
        if(msg.type===3&&msg.invocationId==="1"){
          if(stage!=="subscribe"||msg.error){fail("subscription rejected");return;}
          stage="ready";continue;
        }
        if(msg.type===1&&stage==="ready"&&typeof msg.target==="string"&&msg.target.toLowerCase()==="receivetick"){
          const tick=Array.isArray(msg.arguments)?msg.arguments[0]:null;
          if(tick?.symbol==="XAUUSD")onTick(tick,now);
        }
      }
    }catch{fail("protocol or tick handler failure");}
  }
  function keepAlive(now=Date.now()){
    if(stage==="closed"||stage==="new")return;
    if(now-lastFrameAt>35000){fail("server timeout");return;}
    try{if(stage==="ready"||stage==="subscribe")emit({type:6});}catch{fail("send failed");}
  }
  return {start,receive,keepAlive,status:()=>stage,close:()=>{stage="closed";buffer="";}};
}
