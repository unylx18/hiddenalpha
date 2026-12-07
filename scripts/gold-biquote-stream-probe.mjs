// Standalone, internal-only smoke probe; never writes quote data to logs or database.
import {createRequire} from "node:module";
import {join} from "node:path";
import {createGoldMinuteCollector} from "../lib/market-data/gold-minute-collector.mjs";
const root=process.env.GOLD_PROBE_DEPENDENCIES;
if(!root) throw new Error("GOLD_PROBE_DEPENDENCIES required");
const require=createRequire(join(root,"package.json"));
const signalR=require("@microsoft/signalr");
const collector=createGoldMinuteCollector();
const connection=new signalR.HubConnectionBuilder()
  .withUrl("https://biquote.io/hubs/tick",{transport:signalR.HttpTransportType.WebSockets,skipNegotiation:true})
  .configureLogging(signalR.LogLevel.None)
  .build();
let received=0,closed=0;
connection.on("ReceiveTick",tick=>{
  if(tick?.symbol!=="XAUUSD")return;
  received++;const bar=collector.ingest(tick);
  if(bar)closed++;
});
connection.onclose(()=>collector.reset());
const start=Date.now();
let error=null;
try {
  await connection.start();
  await connection.invoke("Subscribe",["XAUUSD"]);
  await new Promise(resolve=>setTimeout(resolve,Number(process.env.GOLD_PROBE_SECONDS??"25")*1000));
} catch(e) {error=e?.name??"ConnectionError";}
finally{await connection.stop();}
const stats=collector.stats();
console.log(JSON.stringify({source:"biquote",symbol:"XAUUSD",received,closed,accepted:stats.accepted,duplicates:stats.duplicates,rejected:stats.rejected,discontinuities:stats.discontinuities,seconds:Math.round((Date.now()-start)/1000),error}));
if(error||stats.accepted<2)process.exitCode=1;
if(process.env.GOLD_REQUIRE_CLOSED==="1"&&closed<1)process.exitCode=1;
