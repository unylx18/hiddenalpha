// Internal research collector. Does not publish quotes or trade signals.
const MINUTE = 60_000;
const floorMinute = t => Math.floor(t / MINUTE) * MINUTE;
const validPrice = v => typeof v === "number" && Number.isFinite(v) && v > 0;
const validTime = v => typeof v === "string" && /(?:Z|[+-]\d{2}:\d{2})$/i.test(v) && Number.isFinite(Date.parse(v));
function ohlc(p) { return {open:p,high:p,low:p,close:p}; }
function update(c,p) { c.high=Math.max(c.high,p); c.low=Math.min(c.low,p); c.close=p; }
export function createGoldMinuteCollector({maxGapMs=10_000,maxAgeMs=10_000,maxFutureMs=2_000,minTicks=2}={}) {
  if (![maxGapMs,maxAgeMs,maxFutureMs,minTicks].every(Number.isFinite) || maxGapMs<=0 || maxGapMs>=MINUTE || maxAgeMs<0 || maxFutureMs<0 || !Number.isInteger(minTicks)||minTicks<2) throw new Error("Invalid collector policy");
  let current=null,last=null;
  const counts={accepted:0,duplicates:0,rejected:0,discontinuities:0,emitted:0,dropped:0};
  function reset() {if(current) counts.dropped++; current=null;last=null;counts.discontinuities++;}
  function ingest(tick,receivedAt=Date.now()) {
    if (!tick || tick.symbol!=="XAUUSD") return null;
    const t=validTime(tick.timestamp)?Date.parse(tick.timestamp):NaN;
    if (!Number.isFinite(receivedAt) || !Number.isFinite(t) || !validPrice(tick.bid) || !validPrice(tick.ask) || tick.ask<tick.bid || tick.stale===true || tick.marketState==="closed" || receivedAt-t>maxAgeMs || t-receivedAt>maxFutureMs) {counts.rejected++;reset();return null;}
    const {bid,ask}=tick; const minute=floorMinute(t);
    if (last && t===last.t && bid===last.bid && ask===last.ask) {counts.duplicates++;return null;}
    // Multiple distinct ticks can legitimately share a provider timestamp.
    // Preserve arrival order for those. Earlier timestamps are a discontinuity.
    if (last && (t<last.t || t-last.t>maxGapMs)) reset();
    let result=null;
    if(current && minute!==current.start) {
      const end=current.start+MINUTE;
      // Need observed ticks on both sides of the boundary, with no excessive gaps.
      // First bucket after connect/reconnect is always ineligible.
      if(current.eligible && minute===end && t-last.t<=maxGapMs && current.count>=minTicks && end-last.t<=maxGapMs) {
        result={symbol:"XAUUSD",start:current.start,end,bid:current.bid,ask:current.ask,mid:current.mid,tickCount:current.count,quality:"observed-contiguous",source:"biquote"};
        counts.emitted++;
      } else counts.dropped++;
      const eligible=minute===end && t-last.t<=maxGapMs;
      current={start:minute,eligible,bid:ohlc(bid),ask:ohlc(ask),mid:ohlc((bid+ask)/2),count:1};
    } else if(!current) {
      current={start:minute,eligible:false,bid:ohlc(bid),ask:ohlc(ask),mid:ohlc((bid+ask)/2),count:1};
    } else {
      update(current.bid,bid);update(current.ask,ask);update(current.mid,(bid+ask)/2);current.count++;
    }
    last={t,bid,ask};counts.accepted++;
    return result;
  }
  return {ingest,reset,stats:()=>({...counts})};
}
