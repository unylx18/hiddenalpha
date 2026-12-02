"use client";
import {useEffect,useMemo,useState} from "react";
import {Activity,RefreshCw,Star} from "lucide-react";
import {AssetBadge} from "./brand";
import { getInstrument, order, panel, type SymbolKey } from "./instruments";
import {quoteIsFresh,type MarketWatchState} from "./use-market-watch";
import type {WatchSymbol} from "@/lib/trading/v2/market-watch";

const KEY="hiddenalpha:v2:watchlist-pro";
type Sort="favorites"|"name"|"change";
function readPrefs():{favorites:SymbolKey[];sort:Sort;onlyFavorites:boolean}{
  const fallback:{favorites:SymbolKey[];sort:Sort;onlyFavorites:boolean}={
    favorites:[],sort:"favorites",onlyFavorites:false,
  };
  try {
    const raw=window.localStorage.getItem(KEY);
    if(!raw)return fallback;
    const parsed:unknown=JSON.parse(raw);
    if(!parsed||typeof parsed!=="object")return fallback;
    const obj=parsed as Record<string,unknown>;
    const favorites=Array.isArray(obj.favorites)?
      obj.favorites.filter((x):x is SymbolKey=>typeof x==="string"&&order.some(id=>id===x)).slice(0,15):[];
    return {favorites,sort:obj.sort==="name"||obj.sort==="change" ?obj.sort:"favorites",
      onlyFavorites:obj.onlyFavorites===true};
  }catch{return fallback;}
}
function price(value:number):string {
  return value.toLocaleString("en-US",{minimumFractionDigits:value<10?4:2,maximumFractionDigits:value<10?5:2});
}
function Spark({values,id}:{values:number[];id:string}){
  const min=Math.min(...values),max=Math.max(...values),range=Math.max(max-min,Number.EPSILON);
  const points=values.map((v,i)=>(3+i/(values.length-1)*94).toFixed(2)+","+
    (25-(v-min)/range*22).toFixed(2)).join(" ");
  return <svg viewBox="0 0 100 28" role="img" aria-label={id+" completed hourly close trend"}
    className="hidden h-7 w-[70px] shrink-0 sm:block" preserveAspectRatio="none">
    <polyline points={points} fill="none"
      stroke={values.at(-1)!>=values[0]?"#1fc47f":"#f0505c"}
      strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
  </svg>;
}
export default function MarketWatchlist({
  watch,selected,onSelect,query,
}:{watch:MarketWatchState;selected:SymbolKey;onSelect:(id:SymbolKey)=>void;query:string;}){
  const [favorites,setFavorites]=useState<SymbolKey[]>([]);
  const [sort,setSort]=useState<Sort>("favorites");
  const [onlyFavorites,setOnlyFavorites]=useState(false);
  const [hydrated,setHydrated]=useState(false);
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      const prefs=readPrefs();
      setFavorites(prefs.favorites);setSort(prefs.sort);
      setOnlyFavorites(prefs.onlyFavorites);setHydrated(true);
    },0);
    return ()=>window.clearTimeout(timer);
  },[]);
  useEffect(()=>{
    if(!hydrated)return;
    try {window.localStorage.setItem(KEY,JSON.stringify({favorites,sort,onlyFavorites}));}
    catch { /* storage optional */ }
  },[favorites,sort,onlyFavorites,hydrated]);
  function toggle(id:SymbolKey){
    setFavorites(previous=>previous.includes(id)?previous.filter(x=>x!==id):[...previous,id]);
  }
  const shown=useMemo(()=>order.filter(id=>
    (!onlyFavorites||favorites.includes(id))&&
    (!query||id.toLowerCase().includes(query.toLowerCase())||
      getInstrument(id).name.toLowerCase().includes(query.toLowerCase())))
      .sort((a,b)=>{
        if(sort==="name")return a.localeCompare(b);
        if(sort==="change"){
          const quote=(id:SymbolKey)=>getInstrument(id).market==="crypto"?
            watch.quotes[id as WatchSymbol]:undefined;
          const qa=quote(a),qb=quote(b);
          const fa=quoteIsFresh(qa,watch.now),fb=quoteIsFresh(qb,watch.now);
          if(fa!==fb)return fa?-1:1;
          if(fa&&fb&&qa&&qb)return qb.change24hPercent-qa.change24hPercent;
          return a.localeCompare(b);
        }
        const av=favorites.includes(a),bv=favorites.includes(b);
        return av===bv?order.indexOf(a)-order.indexOf(b):av?-1:1;
      }),[favorites,onlyFavorites,sort,watch.quotes,watch.now,query]);
  return <section className={panel+" min-w-0 p-4"}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-[13px] font-bold"><Activity size={16} className="text-[#22c8f5]"/>Market Watchlist</h2>
      <button type="button" onClick={watch.refresh} disabled={watch.loading}
        aria-label="Refresh public Bybit market snapshots"
        className="rounded border border-[#14364d] p-2 text-[#8fe3fb] disabled:opacity-40">
        <RefreshCw size={13} className={watch.loading?"animate-spin":""}/>
      </button>
    </div>
    <div className="my-2 flex gap-2 text-[10px]">
      <label className="flex items-center gap-1 text-[#8eb2c5]">
        <input type="checkbox" checked={onlyFavorites} onChange={e=>setOnlyFavorites(e.target.checked)}/>
        Favorites
      </label>
      <select aria-label="Watchlist sort" value={sort} onChange={e=>setSort(e.target.value as Sort)}
        className="ml-auto rounded border border-[#14364d] bg-[#0a1e2d] px-2 py-1 text-[#8fe3fb]">
        <option value="favorites">Pinned first</option>
        <option value="change">24h change</option>
        <option value="name">Symbol A–Z</option>
      </select>
    </div>
    <div className="max-h-[460px] overflow-y-auto border-t border-[#14364d]">
      {shown.map(id=>{
        const crypto=getInstrument(id).market==="crypto";
        const q=crypto?watch.quotes[id as WatchSymbol]:undefined;
        const fresh=quoteIsFresh(q,watch.now),change=fresh&&q?q.change24hPercent:null;
        const marked=favorites.includes(id);
        return <div key={id} className={"flex min-w-0 items-center gap-1 border-b border-[#0f2a3d] py-2 "+
          (selected===id?"bg-[#0a2647]":"hover:bg-[#0a2647]")}>
          <button type="button" aria-label={(marked?"Unpin ":"Pin ")+id}
            aria-pressed={marked} onClick={()=>toggle(id)}
            className="shrink-0 rounded p-1 text-[#8eb2c5] focus-visible:outline-[#22c8f5]">
            <Star size={14} fill={marked?"#f5b942":"none"} color={marked?"#f5b942":"#8eb2c5"}/>
          </button>
          <button type="button" onClick={()=>onSelect(id)} aria-pressed={selected===id}
            className="flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:outline-[#22c8f5]">
            <AssetBadge id={id} small/>
            <span className="min-w-0 flex-1">
              <strong className="block truncate text-[11px]">{id}</strong>
              <span className="block truncate text-[9px] text-[#8eb2c5]">{crypto?"Bybit linear":"Chart only"}</span>
            </span>
            <span className="min-w-[66px] text-right text-[10px] font-semibold">
              {fresh&&q?price(q.price):crypto?"—":"—"}
            </span>
            <span className={"min-w-[60px] text-right text-[10px] font-bold "+
              (change==null?"text-[#8eb2c5]":change>=0?"text-[#1fc47f]":"text-[#f0505c]")}>
              {change==null?crypto&&q?"Stale":crypto?"—":"Chart":(change>=0?"+":"")+change.toFixed(2)+"%"}
            </span>
            {fresh&&q?.sparkline&&q.sparkline.length>=8
              ?<Spark values={q.sparkline} id={id}/>
              :<span className="hidden w-[70px] text-center text-[10px] text-[#8eb2c5] sm:block">—</span>}
          </button>
        </div>;
      })}
      {!shown.length&&<p className="py-6 text-center text-[11px] text-[#8eb2c5]">No matching markets.</p>}
    </div>
    <div className="pt-2 text-[9px] leading-5 text-[#8eb2c5]">
      {watch.unavailable?"Provider temporarily unavailable. No substitute quotes.":
        "12 Bybit crypto markets; sparkline for BTC, ETH, SOL. Forex/Gold chart only."}
      <div>Freshness expires after 3 minutes. Favorite/sort preferences remain local.</div>
    </div>
  </section>;
}
