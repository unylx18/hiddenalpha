import {DurableObject} from "cloudflare:workers";
import {GoldForwardAdapter} from "../../lib/trading/v2/gold-forward-adapter.ts";
import {createGoldObserver} from "../../lib/trading/v2/gold-shadow-observer.mjs";
import {createGoldMinuteCollector} from "../../lib/market-data/gold-minute-collector.mjs";
import {validateGoldMinute,completedGoldBuckets} from "../../lib/market-data/gold-timeframe-aggregation.mjs";
import {createGoldSignalRSession,GOLD_HUB_URL} from "../../lib/market-data/gold-signalr-session.mjs";

// A single account-local collector. No public market-data or signal endpoints.
export class GoldCollector extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.ctx=ctx; this.env=env; this.sql=ctx.storage.sql;
    this.collector=createGoldMinuteCollector();
    this.socket=null;this.session=null;this.timer=null;
    this.lastAttempt=0;this.lastTickAt=0;this.connectedAt=0;this.lastFault=null;
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_candles (minutes INTEGER NOT NULL CHECK(minutes IN (1,5,60,240)), start INTEGER NOT NULL, end INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(minutes,start), CHECK(end=start+minutes*60000))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_candidate_audit (id TEXT PRIMARY KEY, at INTEGER NOT NULL, strategy TEXT NOT NULL, payload TEXT NOT NULL)");
    this.observer=createGoldObserver({
      adapter:new GoldForwardAdapter(),
      readAfter:(cursor,limit)=>this.sql.exec("SELECT payload FROM gold_candles WHERE minutes=1 AND start>? ORDER BY start LIMIT ?",cursor,limit).toArray().map(x=>JSON.parse(x.payload)),
      recordBlocked:c=>this.sql.exec("INSERT OR IGNORE INTO gold_candidate_audit(id,at,strategy,payload) VALUES(?,?,?,?)",c.id,c.at,c.strategy,JSON.stringify(c))
    });
  }
  persist(bar,now){
    validateGoldMinute(bar);
    if(bar.end>now)throw new Error("future candle");
    this.ctx.storage.transactionSync(()=>{
      const write=(b,minutes)=>{
        const payload=JSON.stringify({...b,minutes});
        const previous=this.sql.exec("SELECT payload FROM gold_candles WHERE minutes=? AND start=?",minutes,b.start).toArray()[0];
        if(previous){if(previous.payload!==payload)throw new Error("conflicting candle");return;}
        this.sql.exec("INSERT INTO gold_candles(minutes,start,end,payload) VALUES(?,?,?,?)",minutes,b.start,b.end,payload);
      };
      const prior=this.sql.exec("SELECT max(start) AS start FROM gold_candles WHERE minutes=1").one().start;
      if(prior!==null&&bar.start<prior)throw new Error("out-of-order candle");
      write(bar,1);
      // Only read the 240-minute tail on a completed 5-minute boundary.
      if(bar.end%300000===0){
        const tail=this.sql.exec("SELECT payload FROM gold_candles WHERE minutes=1 AND end<=? ORDER BY start DESC LIMIT 240",bar.end).toArray().reverse().map(x=>JSON.parse(x.payload));
        for(const c of completedGoldBuckets(tail,now))write(c,c.minutes);
      }
    });
  }
  stop(reason){
    const socket=this.socket;this.socket=null;
    this.session?.close();this.session=null;
    if(this.timer!==null){clearInterval(this.timer);this.timer=null;}
    this.collector.reset();
    this.lastFault=reason;this.connectedAt=0;
    if(socket)try{socket.close(1000,"collector reset");}catch{}
  }
  connect(now){
    if(this.socket||now-this.lastAttempt<30000)return;
    this.lastAttempt=now;this.collector.reset();
    let socket;
    try{socket=new WebSocket(GOLD_HUB_URL);}catch{this.lastFault="socket create failed";return;}
    this.socket=socket;this.connectedAt=now;this.lastTickAt=0;
    const session=createGoldSignalRSession({
      send:data=>{if(this.socket!==socket||socket.readyState!==1)throw new Error("socket unavailable");socket.send(data);},
      onTick:(tick,receivedAt)=>{
        if(this.socket!==socket)return;
        const before=this.collector.stats().accepted;
        const bar=this.collector.ingest(tick,receivedAt);
        if(this.collector.stats().accepted>before)this.lastTickAt=receivedAt;
        if(bar){this.persist(bar,receivedAt);this.observer.observe(bar,receivedAt);}
      },
      onFault:reason=>{if(this.socket===socket)this.stop(reason);}
    });
    this.session=session;
    socket.addEventListener("open",()=>{if(this.socket===socket)try{session.start();}catch{this.stop("handshake send failed");}});
    socket.addEventListener("message",event=>{if(this.socket===socket)session.receive(event.data);});
    socket.addEventListener("error",()=>{if(this.socket===socket)this.stop("socket error");});
    socket.addEventListener("close",()=>{if(this.socket===socket)this.stop("socket closed");});
    this.timer=setInterval(()=>{
      if(this.socket!==socket)return;
      const t=Date.now();
      if(t-this.connectedAt>30000&&session.status()!=="ready"){this.stop("connection timeout");return;}
      if(t-(this.lastTickAt||this.connectedAt)>90000){this.stop("quote timeout");return;}
      session.keepAlive(t);
    },10000);
  }
  async fetch(request){
    // The outer Worker never forwards public HTTP requests. Only its scheduled handler calls this.
    if(request.method!=="POST"||new URL(request.url).pathname!=="/maintain")return new Response(null,{status:404});
    const now=Date.now();
    if(this.env.GOLD_COLLECTOR_ENABLED!=="true"){
      if(this.socket)this.stop("disabled");
      return Response.json({enabled:false});
    }
    this.connect(now);
    this.observer.replay(now);
    const latest=[1,5,60,240].map(minutes=>({minutes,lastEnd:this.sql.exec("SELECT end FROM gold_candles WHERE minutes=? ORDER BY start DESC LIMIT 1",minutes).toArray()[0]?.end??null}));
    return Response.json({enabled:true,session:this.session?.status()??"disconnected",lastTickAt:this.lastTickAt||null,lastFault:this.lastFault,latest,sessionStats:this.collector.stats(),forwardObserver:this.observer.status()});
  }
}
export default {
  fetch(){return new Response(null,{status:404});},
  async scheduled(_event,env){
    const stub=env.GOLD_COLLECTOR.get(env.GOLD_COLLECTOR.idFromName("xauusd-singleton-v1"));
    const response=await stub.fetch("https://internal/maintain",{method:"POST"});
    if(!response.ok)throw new Error("collector maintenance failed");
    // Diagnostics only. Never log prices, credentials or raw market data.
    const state=await response.json();
    console.log("gold-collector",state);
    const token=env.GOLD_COLLECTOR_TOKEN;
    if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))return;
    const iso=n=>typeof n==="number"&&Number.isFinite(n)&&n>0?new Date(n).toISOString():null;
    const latest=n=>iso(state.latest?.find(x=>x.minutes===n)?.lastEnd);
    const observer=state.forwardObserver??{};
    const heartbeat={collector:"xauusd-singleton-v1",observed_at:new Date().toISOString(),session:state.enabled?state.session:"disabled",last_tick_at:iso(state.lastTickAt),m1_close:latest(1),m5_close:latest(5),h1_close:latest(60),h4_close:latest(240),replayed:observer.replayed??0,h1_bars:observer.h1Bars??0,h4_bars:observer.h4Bars??0,d1_bars:observer.d1Bars??0,blocked:observer.blocked??0,publishing:false};
    try{
      const res=await fetch("https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/gold-collector-health",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(heartbeat),signal:AbortSignal.timeout(8000)});
      console.log("gold-heartbeat",{ok:res.ok,status:res.status});
    }catch{console.log("gold-heartbeat",{ok:false,status:"network_error"});}
  }
};
