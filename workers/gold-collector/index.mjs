import {createGoldLedgerOutbox,ledgerPayload} from "../../lib/trading/v2/gold-ledger-outbox.mjs";
import {fetchGoldCalendar,goldNewsGate} from "../../lib/trading/v2/gold-news-gate.mjs";
import {GOLD_PAPER_CALENDAR_REVIEW} from "../../lib/trading/v2/gold-calendar-review.mjs";
import {loadNativeGoldHistory,nativeGoldReadiness,nativeGoldShadowAt,nativePaperCandidates,nativePaperEntryCandidate} from "../../lib/trading/v2/gold-native-mid-shadow.ts";
import {runGoldScheduled} from "../../lib/market-data/gold-heartbeat.mjs";
import {DurableObject} from "cloudflare:workers";
import {createGoldTrialRuntime} from "../../lib/trading/v2/gold-trial-runtime.mjs";
import {GoldForwardAdapter,gatedGoldEntry} from "../../lib/trading/v2/gold-forward-adapter.ts";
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
    this.nativeHistory=null;this.nativeAttempt=0;this.nativePending=false;
    this.calendarSnapshot=null;this.calendarAttempt=0;this.calendarPending=false;
    this.paperControl=null;this.paperControlAttempt=0;this.paperControlPending=false;this.paperCandidates=[];
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_candles (minutes INTEGER NOT NULL CHECK(minutes IN (1,5,60,240)), start INTEGER NOT NULL, end INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(minutes,start), CHECK(end=start+minutes*60000))");
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_candidate_audit (id TEXT PRIMARY KEY, at INTEGER NOT NULL, strategy TEXT NOT NULL, payload TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_native_mid_audit (id TEXT PRIMARY KEY, at INTEGER NOT NULL, strategy TEXT NOT NULL, model TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_native_paper_decisions (id TEXT PRIMARY KEY, at INTEGER NOT NULL, strategy TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_trial_positions (id TEXT PRIMARY KEY, status TEXT NOT NULL, payload TEXT NOT NULL)");
    this.sql.exec("CREATE TABLE IF NOT EXISTS gold_ledger_outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, payload TEXT NOT NULL)");
    this.outbox=createGoldLedgerOutbox({
      token:this.env.GOLD_LEDGER_TOKEN,
      peek:()=>this.sql.exec("SELECT seq,payload FROM gold_ledger_outbox ORDER BY seq LIMIT 1").toArray()[0]??null,
      ack:seq=>this.sql.exec("DELETE FROM gold_ledger_outbox WHERE seq=?",seq),
      send:(payload,token)=>fetch("https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/gold-trial-ledger",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:payload,signal:AbortSignal.timeout(8000)})
    });
    this.trials=createGoldTrialRuntime({
      entry:gatedGoldEntry,
      calendar:now=>goldNewsGate(this.calendarSnapshot,GOLD_PAPER_CALENDAR_REVIEW,now),
      enabled:()=>this.paperCanAdmit(Date.now()),
      readOpen:()=>{const row=this.sql.exec("SELECT payload FROM gold_trial_positions WHERE status='OPEN' LIMIT 1").toArray()[0];return row?JSON.parse(row.payload):null;},
      save:p=>this.ctx.storage.transactionSync(()=>{
        const previous=this.sql.exec("SELECT status,payload FROM gold_trial_positions WHERE id=?",p.id).toArray()[0];
        this.sql.exec("INSERT INTO gold_trial_positions(id,status,payload) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET status=excluded.status,payload=excluded.payload",p.id,p.status,JSON.stringify(p));
        // No update event for an unchanged open state; only the opening and terminal transition.
        if(!previous||previous.status!==p.status)this.sql.exec("INSERT INTO gold_ledger_outbox(payload) VALUES(?)",JSON.stringify(ledgerPayload(p)));
      })
    });
    this.observer=createGoldObserver({
      onCandidate:()=>({status:"BLOCKED",reason:"ORIGINAL_PAIRED_MODEL_DISABLED"}),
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
        for(const c of completedGoldBuckets(tail,now)){
          write(c,c.minutes);
          if(this.nativeHistory&&(c.minutes===60||c.minutes===240)){
            // Native-mid context never creates a trial position. Keep metadata
            // separately; failed experimental calculations cannot stop collection.
            try{
              for(const result of nativeGoldShadowAt(this.nativeHistory,{at:c.end,...c.mid},c.minutes,c.end)){
                const x=result.candidate;
                this.sql.exec("INSERT OR IGNORE INTO gold_native_mid_audit(id,at,strategy,model) VALUES(?,?,?,?)",result.model+":"+x.strategy+":"+x.at,x.at,x.strategy,result.model);
              }
            }catch{console.log("gold-native-mid",{ok:false,reason:"calculation_rejected"});}
          }
        }
      }
    });
  }
  stop(reason){
    const socket=this.socket;this.socket=null;
    this.session?.close();this.session=null;
    if(this.timer!==null){clearInterval(this.timer);this.timer=null;}
    this.collector.reset();
    this.trials.invalidate("Collector continuity lost");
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
        const before=this.collector.stats();
        const bar=this.collector.ingest(tick,receivedAt);
        const after=this.collector.stats();
        if(after.discontinuities>before.discontinuities)this.trials.invalidate("Collector discontinuity");
        if(after.accepted>before.accepted){this.lastTickAt=receivedAt;this.trials.onTick(tick,receivedAt,bar);}
        if(bar){this.persist(bar,receivedAt);this.observer.observe(bar,receivedAt,tick);this.evaluatePaper(bar,tick,receivedAt);}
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
  paperCanAdmit(now){
    const s=this.paperControl;
    return Boolean(s&&s.enabled&&now-s.checkedAt>=0&&now-s.checkedAt<=120000&&s.start<=now&&now<s.end&&this.outbox.canAdmit()&&this.session?.status()==="ready"&&goldNewsGate(this.calendarSnapshot,GOLD_PAPER_CALENDAR_REVIEW,now).allowed);
  }
  refreshPaperControl(now){
    const token=this.env.GOLD_LEDGER_TOKEN;
    if(!/^[a-f0-9]{64}$/.test(token??"")||this.paperControlPending||now-this.paperControlAttempt<45000)return;
    this.paperControlPending=true;this.paperControlAttempt=now;
    this.ctx.waitUntil(fetch("https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/gold-trial-ledger",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({action:"status"}),signal:AbortSignal.timeout(7000)})
      .then(async r=>{if(!r.ok)throw Error("control unavailable");const x=await r.json(),start=Date.parse(x.trialStart),end=Date.parse(x.trialEnd);this.paperControl=x.ok===true&&x.enabled===true&&Number.isFinite(start)&&Number.isFinite(end)?{enabled:true,start,end,checkedAt:Date.now()}:null;})
      .catch(()=>{this.paperControl=null;}).finally(()=>{this.paperControlPending=false;}));
  }
  evaluatePaper(bar,tick,now){
    if(!this.paperCanAdmit(now))return;
    for(const original of this.paperCandidates){
      const candidate=nativePaperEntryCandidate(original,bar.end);
      if(!candidate)continue;
      const id=original.model+":"+original.strategy+":"+original.decisionAt;
      if(this.sql.exec("SELECT id FROM gold_native_paper_decisions WHERE id=?",id).toArray().length)continue;
      // Claim before admission; a restart cannot replay a historical decision.
      this.sql.exec("INSERT INTO gold_native_paper_decisions(id,at,strategy) VALUES(?,?,?)",id,original.decisionAt,original.strategy);
      const result=this.trials.candidate(candidate,bar,tick,now);
      console.log("gold-paper-decision",{model:original.model,strategy:original.strategy,decisionAt:original.decisionAt,status:result.status,reason:result.reason});
      if(result.status==="OPEN")break;
    }
    this.paperCandidates=this.paperCandidates.filter(x=>now<x.decisionAt+180000);
  }
  refreshCalendar(now){
    if(this.calendarPending||now-this.calendarAttempt<60000)return;
    this.calendarPending=true;this.calendarAttempt=now;
    this.ctx.waitUntil(fetchGoldCalendar(now).then(s=>{this.calendarSnapshot=s;}).catch(()=>{this.calendarSnapshot=null;}).finally(()=>{this.calendarPending=false;}));
  }
  refreshNativeHistory(now){
    const nearBoundary=now%3600000<180000;
    if(this.nativePending||now-this.nativeAttempt<(nearBoundary?45000:600000))return;
    this.nativeAttempt=now;this.nativePending=true;
    // Keep refresh independent from the heartbeat response.
    this.ctx.waitUntil(loadNativeGoldHistory(now).then(h=>{
      this.nativeHistory=h;
      this.paperCandidates=nativePaperCandidates(h,Date.now());
      console.log("gold-native-mid",nativeGoldReadiness(h,Date.now()));
    }).catch(()=>{console.log("gold-native-mid",{ok:false,reason:"history_unavailable"});}).finally(()=>{this.nativePending=false;}));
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
    this.refreshNativeHistory(now);
    this.refreshCalendar(now);
    this.refreshPaperControl(now);
    this.ctx.waitUntil(this.outbox.flush().catch(()=>console.log("gold-ledger",{ok:false,reason:"flush_failed"})));
    this.observer.replay(now);
    const latest=[1,5,60,240].map(minutes=>({minutes,lastEnd:this.sql.exec("SELECT end FROM gold_candles WHERE minutes=? ORDER BY start DESC LIMIT 1",minutes).toArray()[0]?.end??null}));
    return Response.json({enabled:true,session:this.session?.status()??"disconnected",lastTickAt:this.lastTickAt||null,lastFault:this.lastFault,latest,sessionStats:this.collector.stats(),forwardObserver:this.observer.status(),trialRuntime:this.trials.status(),nativeMidHistory:this.nativeHistory?nativeGoldReadiness(this.nativeHistory,now):null,calendarGate:goldNewsGate(this.calendarSnapshot,GOLD_PAPER_CALENDAR_REVIEW,now),ledgerDelivery:this.outbox.status(),paperAdmission:this.paperCanAdmit(now),paperControlConfigured:Boolean(this.paperControl)});
  }
}
export default {
  fetch(){return new Response(null,{status:404});},
  async scheduled(_event,env){
    await runGoldScheduled({
      token:env.GOLD_COLLECTOR_TOKEN,
      maintain:async()=>{
        const stub=env.GOLD_COLLECTOR.get(env.GOLD_COLLECTOR.idFromName("xauusd-singleton-v1"));
        const response=await stub.fetch("https://internal/maintain",{method:"POST",signal:AbortSignal.timeout(8000)});
        if(!response.ok)throw Error("Collector maintenance failed");
        return response.json();
      },
      send:(body,token)=>fetch("https://gnmwktrldlbvtcmnixwh.supabase.co/functions/v1/gold-collector-health",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(8000)}),
      report:(name,status)=>console.log(name,status)
    });
  }
};
