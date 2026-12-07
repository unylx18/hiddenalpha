// SQLite research store for a single persistent collector process (Node >=22.13).
// Not a shared production database. Never expose market data over HTTP.
import {DatabaseSync} from "node:sqlite";
import {validateGoldMinute,completedGoldBuckets} from "./gold-timeframe-aggregation.mjs";
const MIN=60000;
export function openGoldCandleStore(path) {
  const db=new DatabaseSync(path);
  db.exec("PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;");
  db.exec("CREATE TABLE IF NOT EXISTS gold_candles(minutes INTEGER NOT NULL CHECK(minutes IN (1,5,60,240)), start INTEGER NOT NULL, end INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(minutes,start), CHECK(end=start+minutes*60000))");
  const get=db.prepare("SELECT payload FROM gold_candles WHERE minutes=? AND start=?");
  const insert=db.prepare("INSERT INTO gold_candles(minutes,start,end,payload) VALUES(?,?,?,?)");
  const tail=db.prepare("SELECT payload FROM gold_candles WHERE minutes=1 AND end<=? ORDER BY start DESC LIMIT 240");
  const count=db.prepare("SELECT count(*) AS n FROM gold_candles WHERE minutes=?");
  const latest=db.prepare("SELECT max(start) AS start FROM gold_candles WHERE minutes=1");
  const pack=(b,minutes)=>{
    const q={symbol:b.symbol,source:b.source,quality:b.quality,minutes,start:b.start,end:b.end,tickCount:b.tickCount};
    for(const s of ["bid","ask","mid"]){const x=b[s];q[s]={open:x.open,high:x.high,low:x.low,close:x.close};}
    return JSON.stringify(q);
  };
  function append(b,minutes){
    const payload=pack(b,minutes), previous=get.get(minutes,b.start);
    if(previous){if(previous.payload!==payload)throw new Error("Conflicting historical candle");return false;}
    insert.run(minutes,b.start,b.end,payload);return true;
  }
  function persistMinute(bar,asOf=Date.now()){
    validateGoldMinute(bar);
    if(!Number.isSafeInteger(asOf)||bar.end>asOf)throw new Error("Incomplete candle");
    db.exec("BEGIN IMMEDIATE");
    try {
      const prior=latest.get().start;
      if(prior!==null&&bar.start<prior&&!get.get(1,bar.start))throw new Error("Out-of-order candle");
      const added=append(bar,1), emitted=[];
      const rows=tail.all(bar.end).reverse().map(x=>JSON.parse(x.payload));
      // Close only complete buckets at the current M1 boundary.
      // Never infer a missing minute; duplicate snapshots are immutable.
      for(const candidate of completedGoldBuckets(rows,asOf)) if(append(candidate,candidate.minutes)) emitted.push(candidate.minutes);
      db.exec("COMMIT");return {added,emitted};
    } catch(e){db.exec("ROLLBACK");throw e;}
  }
  return {persistMinute,count:minutes=>count.get(minutes).n,read:(minutes,start)=>{const r=get.get(minutes,start);return r?JSON.parse(r.payload):null;},close:()=>db.close()};
}
