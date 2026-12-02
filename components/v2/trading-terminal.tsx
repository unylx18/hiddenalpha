"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { CircleHelp, Search, Maximize2, Minimize2 } from "lucide-react";
import { getInstrument, order, timeframes, type Market, type SymbolKey } from "./instruments";
import { AssetBadge } from "./brand";
import LiveMarketQuote from "./live-market-quote";
import TradingViewChart from "./tradingview-chart";
import DashboardLocalSummary from "./dashboard-local-summary";
import AlphaDecisionBrief, {type VerifiedAlpha} from "./alpha-decision-brief";
import AlphaInsightsGrid from "./alpha-insights-grid";
import SignalCard from "./signal-card";
import SignalBell from "./signal-bell";
import TopMarketStrip from "./top-market-strip";
import MarketWatchlist from "./market-watchlist";
import {useMarketWatch,quoteIsFresh} from "./use-market-watch";
import FirstRunGuide from "./first-run-guide";
import {ONBOARDING_STORAGE_KEY,readOnboardingState,type OnboardingState} from "@/lib/trading/v2/onboarding";
import {TERMINAL_PREFS_KEY,parseTerminalPrefs,decodeTerminalLink} from "@/lib/trading/v2/terminal-preferences";
import {decodeScannerChartLink} from "@/lib/trading/v2/market-scanner-model";
import {useUniverse} from "./use-universe";
import {formatPrice as fmtPrice} from "@/lib/trading/v2/market-pulse";

type AnalysisState = {
  key: string;
  loading: boolean;
  data: VerifiedAlpha | null;
  error: string;
  stale: boolean;
  provider: string;
  volumeKind: string;
};

const frameDuration: Record<string, number> = {
  "1m": 60_000, "3m": 180_000, "5m": 300_000, "15m": 900_000,
  "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000,
};

function readAlpha(input: unknown): VerifiedAlpha | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  if (typeof value.symbol !== "string" || typeof value.timeframe !== "string" ||
      typeof value.timestamp !== "string") return null;
  if (!value.market || !value.trend || !value.momentum || !value.volume || !value.volatility ||
      typeof value.market !== "object" || typeof value.trend !== "object" ||
      typeof value.momentum !== "object" || typeof value.volume !== "object" ||
      typeof value.volatility !== "object") return null;
  const market = value.market as Record<string, unknown>;
  const trend = value.trend as Record<string, unknown>;
  const momentum = value.momentum as Record<string, unknown>;
  const volume = value.volume as Record<string, unknown>;
  const volatility = value.volatility as Record<string, unknown>;
  const goodNum = (v: unknown) => typeof v === "number" && Number.isFinite(v);
  if (!["BULLISH", "BEARISH", "NEUTRAL"].includes(String(market.bias)) ||
      !goodNum(market.score) || !goodNum(market.confidence) ||
      typeof trend.direction !== "string" || !goodNum(trend.strength) ||
      typeof momentum.direction !== "string" || !goodNum(momentum.strength) ||
      typeof volume.condition !== "string" || !goodNum(volume.ratio) ||
      typeof volatility.level !== "string" ||
      !(volatility.percentage === null || goodNum(volatility.percentage))) return null;
  if (!["BULLISH","BEARISH","NEUTRAL"].includes(String(value.marketRegime)) ||
      !Array.isArray(value.reasons) || value.reasons.length > 8 ||
      !value.reasons.every((r:unknown)=>typeof r==="string")) return null;
  const levels = value.keyLevels;
  if (!levels || typeof levels !== "object") return null;
  const k = levels as Record<string, unknown>;
  const validLevel=(v:unknown):boolean => v === null ||
    (typeof v === "number" && Number.isFinite(v) && v > 0);
  if (k.method!=="completed-candle-swings" ||
      typeof k.referenceClose!=="number" || !Number.isFinite(k.referenceClose) ||
      !["r1","r2","s1","s2"].every(key=>validLevel(k[key]))) return null;
  if (typeof market.score !== "number" || market.score < -100 || market.score > 100 ||
      typeof market.confidence !== "number" || market.confidence < 0 || market.confidence > 100) return null;
  return value as VerifiedAlpha;
}

export default function TradingTerminal() {
  const [market, setMarket] = useState<Market>("crypto");
  const [symbol, setSymbol] = useState<SymbolKey>("BTCUSDT");
  const [timeframe, setTimeframe] = useState("15m");
  const [query, setQuery] = useState("");
  const [analysisState, setAnalysisState] = useState<AnalysisState | null>(null);
  const [focusMode,setFocusMode]=useState(false);
  const [suggestionIndex,setSuggestionIndex]=useState(0);
  const [searchOpen,setSearchOpen]=useState(false);
  const [prefsReady,setPrefsReady]=useState(false);
  const [tourOpen,setTourOpen]=useState(false);
  const watch=useMarketWatch();
  const controller = useRef<AbortController | null>(null);
  const searchRef=useRef<HTMLInputElement>(null);
  const selected = getInstrument(symbol);
  const universe = useUniverse(searchOpen);
  const analysisKey = symbol + ":" + timeframe;
  const state = analysisState?.key === analysisKey ? analysisState : null;
  const analysis = state?.data ?? null;
  const oldData = state?.stale ?? false;
  const crypto = market === "crypto";
  const hasFreshCrypto=Object.values(watch.quotes).some(quote=>quoteIsFresh(quote,watch.now));
  const feedState=watch.loading?"loading":watch.unavailable||!hasFreshCrypto?"unavailable":"ready";
  const openTour=useCallback(()=>setTourOpen(true),[]);
  const finishTour=useCallback((choice:Exclude<OnboardingState,"pending">)=>{
    setTourOpen(false);
    try{window.localStorage.setItem(ONBOARDING_STORAGE_KEY,choice);}catch{}
  },[]);
  const dismissTour=useCallback(()=>finishTour("dismissed"),[finishTour]);
  const completeTour=useCallback(()=>finishTour("completed"),[finishTour]);
  const q=query.trim().toUpperCase().replace(/[^A-Z0-9]/g,"");
  const forexHits=q?order.filter(id=>getInstrument(id).market==="forex"&&(id.includes(q)||getInstrument(id).name.toUpperCase().includes(q))):[];
  const cryptoHits=q?(universe.rows.length
    ? universe.rows.filter(r=>r.base.startsWith(q)||r.symbol.startsWith(q)).concat(universe.rows.filter(r=>!r.base.startsWith(q)&&r.base.includes(q))).map(r=>r.symbol)
    : order.filter(id=>id.includes(q)&&getInstrument(id).market==="crypto")):[];
  const matches=[...cryptoHits,...forexHits].slice(0,10);
  const quoteOf=(id:string)=>universe.rows.find(r=>r.symbol===id);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(()=>{
    const id=window.setTimeout(()=>{
      let saved:string|null=null;
      try{saved=window.localStorage.getItem(ONBOARDING_STORAGE_KEY);}catch{}
      if(readOnboardingState(saved)==="pending")setTourOpen(true);
    },350);
    return ()=>window.clearTimeout(id);
  },[]);
  useEffect(()=>{
    const timer=window.setTimeout(()=>{
      let saved=null;
      try{saved=parseTerminalPrefs(window.localStorage.getItem(TERMINAL_PREFS_KEY));}catch{}
      const deep=decodeTerminalLink(window.location.search)??decodeScannerChartLink(window.location.search);
      const next=deep??saved;
      if(next){
        setSymbol(next.symbol);
        setTimeframe(next.timeframe);
        setMarket(getInstrument(next.symbol).market);
      }
      setPrefsReady(true);
    },0);
    return ()=>window.clearTimeout(timer);
  },[]);
  useEffect(()=>{
    if(!prefsReady)return;
    try{window.localStorage.setItem(TERMINAL_PREFS_KEY,JSON.stringify({symbol,timeframe}));}catch{}
  },[prefsReady,symbol,timeframe]);
  useEffect(()=>{
    function keyboard(e:KeyboardEvent){
      if(e.defaultPrevented||e.altKey||document.querySelector('[role="dialog"]'))return;
      const el=e.target instanceof HTMLElement?e.target:null;
      const typing=el&&(el.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(el.tagName));
      const cmd=(e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k";
      if(cmd||(e.key==="/"&&!typing&&!e.metaKey&&!e.ctrlKey)){
        e.preventDefault();searchRef.current?.focus();setSearchOpen(true);
      }else if(e.key.toLowerCase()==="f"&&!typing&&!e.metaKey&&!e.ctrlKey){
        e.preventDefault();setFocusMode(previous=>!previous);
      }else if(e.key==="Escape"&&focusMode&&document.activeElement!==searchRef.current){
        setFocusMode(false);
      }
    }
    window.addEventListener("keydown",keyboard);
    return ()=>window.removeEventListener("keydown",keyboard);
  },[focusMode]);

  useEffect(() => {
    if (!analysisState?.data || analysisState.stale) return;
    const duration = frameDuration[analysisState.data.timeframe] ?? 900_000;
    const openedAt = Date.parse(analysisState.data.timestamp);
    const cutoff = openedAt + duration + Math.max(duration * 2, 120_000);
    const delay = Number.isFinite(cutoff) ? Math.max(0, cutoff - Date.now() + 25) : 0;
    const timer = window.setTimeout(() => {
      setAnalysisState((previous) =>
        previous?.key === analysisState.key && previous.data === analysisState.data
          ? { ...previous, stale: true }
          : previous
      );
    }, delay);
    return () => window.clearTimeout(timer);
  }, [analysisState]);



  function selectSymbol(id: SymbolKey) {
    controller.current?.abort();
    setSymbol(id);
    setMarket(getInstrument(id).market);
    setQuery("");
    setSearchOpen(false);
    setSuggestionIndex(0);
  }

  function selectMarket(next: Market) {
    controller.current?.abort();
    setMarket(next);
    setSymbol(next === "crypto" ? "BTCUSDT" : "XAUUSD");
  }

  async function analyze() {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    const key = analysisKey;
    setAnalysisState({key, loading: true, data: null, error: "", stale: false, provider: "", volumeKind: ""});
    try {
      const qs = new URLSearchParams({symbol, timeframe});
      const endpoint = crypto ? "/api/v2/analysis?" : "/api/v2/forex/analysis?";
      const result = await fetch(endpoint + qs.toString(), {
        cache: "no-store", signal: active.signal,
      });
      const payload: unknown = await result.json();
      if (!payload || typeof payload !== "object") throw new Error("Invalid engine response");
      const response = payload as Record<string, unknown>;
      const data = readAlpha(response.alpha);
      if (!result.ok || response.success !== true || !data) {
        throw new Error(typeof response.error === "string" ? response.error : "Market context unavailable");
      }
      if ((crypto && response.provider !== "bybit") ||
          (!crypto && (response.provider !== "oanda" || response.volumeKind !== "price_updates"))) {
        throw new Error("Wrong market data source returned from provider");
      }
      if (data.symbol !== symbol || data.timeframe.toLowerCase() !== timeframe.toLowerCase()) {
        throw new Error("Context response mismatch");
      }
      const sampledAt = Date.parse(data.timestamp);
      const duration = frameDuration[timeframe] ?? 900_000;
      const expiresAt = sampledAt + duration + Math.max(duration * 2, 120_000);
      const stale = !Number.isFinite(sampledAt) || Date.now() >= expiresAt;
      if (!active.signal.aborted) setAnalysisState({key, loading: false, data, error: "", stale,
        provider: String(response.provider), volumeKind: String(response.volumeKind ?? "")});
    } catch (error) {
      if (!active.signal.aborted) setAnalysisState({
        key, loading: false, data: null, stale: false, provider: "", volumeKind: "",
        error: error instanceof Error ? error.message : "Market context unavailable",
      });
    }
  }

  const feedTone = feedState==="ready" ? "bg-[var(--ha-bull)]" : feedState==="loading" ? "bg-[var(--ha-warn)]" : "bg-[var(--ha-bear)]";
  const feedText = feedState==="ready" ? "Live" : feedState==="loading" ? "Menghubungkan" : "Feed offline";

  return (
    <div className="font-sans text-[var(--ha-ink)]">
        <main className="min-w-0">
          <header className="sticky top-14 z-30 border-b border-[var(--ha-line)] bg-[rgba(3,9,15,.86)] backdrop-blur-xl lg:top-0">
            <div className="flex items-center gap-2 px-3 py-2.5 lg:gap-3 lg:px-5">
              <div className="relative flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--ha-line)] bg-[var(--ha-surface)] px-3 py-2 transition focus-within:border-[var(--ha-cyan)] sm:max-w-[340px]">
                <Search size={15} className="shrink-0 text-[var(--ha-faint)]"/>
                <input ref={searchRef} value={query} onFocus={()=>setSearchOpen(true)}
                  onChange={event=>{setQuery(event.target.value);setSuggestionIndex(0);setSearchOpen(true);}}
                  onKeyDown={event=>{
                    if(event.key==="Escape"){setQuery("");setSearchOpen(false);searchRef.current?.blur();}
                    else if(event.key==="ArrowDown"){event.preventDefault();setSuggestionIndex(i=>Math.min(i+1,Math.max(0,matches.length-1)));}
                    else if(event.key==="ArrowUp"){event.preventDefault();setSuggestionIndex(i=>Math.max(0,i-1));}
                    else if(event.key==="Enter"&&matches.length){event.preventDefault();selectSymbol(matches[suggestionIndex]??matches[0]);}
                  }}
                  aria-label="Cari pasar" aria-keyshortcuts="Meta+K Control+K /"
                  role="combobox" aria-autocomplete="list"
                  aria-expanded={searchOpen&&matches.length>0} aria-controls="v2-search-results"
                  placeholder={universe.rows.length?`Cari ${universe.rows.length} pasar…`:"Cari pasar…"}
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--ha-ink)] outline-none placeholder:text-[var(--ha-faint)]"/>
                <kbd className="hidden rounded border border-[var(--ha-line-strong)] px-1.5 text-[10px] text-[var(--ha-faint)] sm:inline">⌘K</kbd>
                {searchOpen&&query.trim()&&<div id="v2-search-results" role="listbox"
                  className="absolute left-0 top-full z-50 mt-1.5 max-h-72 w-full min-w-[280px] overflow-y-auto rounded-xl border border-[var(--ha-line-strong)] bg-[var(--ha-panel-2)] p-1 shadow-[0_24px_60px_-20px_rgba(0,0,0,.8)]">
                  {matches.length?matches.map((id,i)=><button key={id} role="option"
                    aria-selected={i===suggestionIndex} type="button"
                    onMouseDown={event=>event.preventDefault()}
                    onClick={()=>selectSymbol(id)}
                    className={"flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[12px] "+(i===suggestionIndex?"bg-[var(--ha-cyan-soft)]":"hover:bg-[var(--ha-raised)]")}>
                    <AssetBadge id={id} small/><span className="flex-1 font-semibold">{id.replace(/USDT$/,"")}<span className="font-normal text-[var(--ha-faint)]">{id.endsWith("USDT")?"/USDT":""}</span></span>
                    {quoteOf(id)?<span className="text-right tabular-nums"><span className="block text-[12px]">{fmtPrice(quoteOf(id)!.price)}</span>
                      <span className={"block text-[10px] "+(quoteOf(id)!.change24h>=0?"text-[var(--ha-bull)]":"text-[var(--ha-bear)]")}>{quoteOf(id)!.change24h>=0?"+":""}{quoteOf(id)!.change24h.toFixed(2)}%</span></span>
                      :<span className="text-[10px] uppercase tracking-wider text-[var(--ha-faint)]">{getInstrument(id).market==="forex"?"Forex":"Crypto"}</span>}
                  </button>):<p className="px-3 py-3 text-[12px] text-[var(--ha-muted)]">{universe.loading?"Memuat daftar pasar…":"Tidak ada pasar yang cocok"}</p>}
                </div>}
              </div>
              <div className="hidden rounded-lg border border-[var(--ha-line)] bg-[var(--ha-surface)] p-0.5 md:flex">
                {(["crypto","forex"] as Market[]).map(type =>
                  <button type="button" key={type} aria-pressed={market===type} onClick={()=>selectMarket(type)}
                    className={"rounded-md px-3.5 py-1.5 text-[12px] font-semibold transition " +
                      (market === type ? "bg-[var(--ha-raised)] text-[var(--ha-ink)] shadow-[inset_0_0_0_1px_var(--ha-line-strong)]" : "text-[var(--ha-muted)] hover:text-[var(--ha-ink)]")}>
                    {type === "crypto" ? "Crypto" : "Forex & Emas"}
                  </button>)}
              </div>
              <div className="ml-auto flex shrink-0 items-center gap-2">
                <span className="hidden items-center gap-2 rounded-full border border-[var(--ha-line)] px-3 py-1.5 text-[11px] text-[var(--ha-muted)] sm:inline-flex">
                  <span className={"h-1.5 w-1.5 rounded-full "+feedTone}/>{feedText}
                </span>
                <span className="hidden lg:block"><SignalBell/></span>
                <button type="button" onClick={openTour} title="Buka panduan singkat"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--ha-line)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--ha-muted)] transition hover:text-[var(--ha-ink)] focus-visible:outline-2 focus-visible:outline-[var(--ha-cyan)]">
                  <CircleHelp size={14}/> <span className="hidden sm:inline">Panduan</span>
                </button>
              </div>
            </div>
            <div className="border-t border-[var(--ha-line)] px-3 py-1.5 lg:px-5">
              <TopMarketStrip selected={symbol} onSelect={selectSymbol} watch={watch}/>
            </div>
          </header>

          <div className="mx-auto max-w-[1760px] px-3 py-3 lg:px-5 lg:py-4">
            <div className={focusMode?"grid gap-3":"grid gap-3 xl:grid-cols-[minmax(0,1fr)_400px]"}>
              <section className="ha-panel min-w-0 overflow-hidden">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <AssetBadge id={symbol}/>
                    <div>
                      <h1 className="text-[20px] font-semibold leading-none tracking-tight">{symbol.endsWith("USDT")?<>{symbol.slice(0,-4)}<span className="text-[var(--ha-faint)]">/USDT</span></>:symbol}</h1>
                      <div className="mt-1 text-[11px] text-[var(--ha-faint)]">{selected.name} · {selected.venue}</div>
                    </div>
                  </div>
                  <LiveMarketQuote symbol={symbol}/>
                  <div className="ml-auto flex items-center gap-2">
                    <div role="group" aria-label="Timeframe" className="flex rounded-lg border border-[var(--ha-line)] bg-[var(--ha-bg)] p-0.5">
                      {timeframes.map(tf=><button type="button" key={tf} aria-pressed={timeframe===tf} onClick={()=>{controller.current?.abort();setTimeframe(tf);}}
                        className={"rounded-md px-2.5 py-1 text-[11px] font-semibold tabular-nums transition " +
                          (timeframe === tf ? "bg-[var(--ha-cyan)] text-[#03121c]" : "text-[var(--ha-muted)] hover:text-[var(--ha-ink)]")}>{tf.toUpperCase()}</button>)}
                    </div>
                    <button type="button" onClick={()=>setFocusMode(v=>!v)}
                      aria-pressed={focusMode} aria-label={focusMode?"Exit chart focus mode":"Enter chart focus mode"}
                      title="Focus chart (F)"
                      className="rounded-lg border border-[var(--ha-line)] p-2 text-[var(--ha-muted)] transition hover:text-[var(--ha-ink)]">
                      {focusMode?<Minimize2 size={15}/>:<Maximize2 size={15}/>}
                    </button>
                  </div>
                </div>
                <div className="border-t border-[var(--ha-line)]">
                  <TradingViewChart symbol={symbol} timeframe={timeframe} focus={focusMode}/>
                </div>
              </section>

              {!focusMode&&<aside className="grid content-start gap-3">
                <SignalCard alpha={analysis} stale={oldData} crypto={crypto}
                  loading={state?.loading===true} onAnalyze={analyze}/>
                <AlphaDecisionBrief
                  alpha={analysis}
                  stale={oldData}
                  loading={state?.loading===true}
                  error={state?.error??""}
                  symbol={symbol}
                  timeframe={timeframe}
                  crypto={crypto}
                  onAnalyze={analyze}
                />
              </aside>}
            </div>

            {!focusMode&&<div className="mt-3"><AlphaInsightsGrid
              alpha={analysis}
              stale={oldData}
              symbol={symbol}
              crypto={crypto}
            /></div>}

            {!focusMode&&<div className="mt-3 grid gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
              <MarketWatchlist
                watch={watch}
                selected={symbol}
                onSelect={selectSymbol}
                query={query}
              />
              <DashboardLocalSummary/>
            </div>}
            <footer className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--ha-line)] pt-3 text-[11px] text-[var(--ha-faint)]">
              <span>Chart oleh TradingView. Data pasar dari Bybit. Analisis berbasis aturan dari candle tertutup, bukan saran keuangan.</span>
              <Link href="/radar" className="hover:text-[var(--ha-muted)]">Buka Radar Pasar →</Link>
            </footer>
          </div>
        </main>
      {tourOpen&&<FirstRunGuide open={true} onDismiss={dismissTour} onComplete={completeTour}/>}
    </div>
  );
}
