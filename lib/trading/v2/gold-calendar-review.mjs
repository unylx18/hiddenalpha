// Official cross-checks reviewed on 2026-12-07 UTC. This limited review is
// not complete coverage approval; retain the fail-closed calendar contract.
// BLS: https://www.bls.gov/schedule/2026/12_sched_list.htm
// Fed: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm
// BEA: https://www.bea.gov/news/schedule/full
const utc=s=>Date.parse(s);
export const GOLD_CALENDAR_REVIEW=Object.freeze({
 approved:false,
 reviewedAt:utc("2026-12-07T00:00:00Z"),
 validUntil:utc("2026-12-14T00:00:00Z"),
 required:[{at:utc("2026-12-10T13:30:00Z"),namePattern:"CPI"}],
 blackouts:[
  {from:utc("2026-12-08T00:00:00Z"),to:utc("2026-12-10T13:00:00Z"),reason:"FOMC meeting and immediate aftermath; Dec 8 releases"},
  {from:utc("2026-12-10T13:00:00Z"),to:utc("2026-12-10T14:00:00Z"),reason:"CPI and real earnings"}
 ],
 reason:"Partial independent schedule verification only"
});

// Paper-only policy: validate the scheduled high-impact provider feed and
// independently confirmed CPI, with conservative official blackout windows.
// This is NOT comprehensive news coverage approval and never authorizes the
// original strategy or broker trades. Expiry remains fail closed.
export const GOLD_PAPER_CALENDAR_REVIEW=Object.freeze({...GOLD_CALENDAR_REVIEW,approved:true,scope:"scheduled-news-paper-only",blackouts:[...GOLD_CALENDAR_REVIEW.blackouts,{from:utc("2026-12-10T14:00:00Z"),to:utc("2026-12-11T00:00:00Z"),reason:"CPI day conservative extension"}]});
