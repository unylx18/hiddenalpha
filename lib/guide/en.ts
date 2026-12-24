import type { Widen } from "../i18n/widen.ts";
import type { guideId } from "./id.ts";

/** Guide content, English. Short sentences: one screen per page. Same shape as `id.ts`. */
export const guideEn = {
  quick: [
    { title: "See the market colour", text: "Mostly green means the market is rising. Mostly red means it is falling." },
    { title: "Pick a signal", text: "It has an entry price, a loss limit and a target. LONG means buy, SHORT means sell." },
    { title: "Protect your capital", text: "Lose 1% at most per trade. Signals can be wrong, so always set the stop." },
  ],
  chapters: {
    radar: { title: "Radar", short: "Is the market rising or falling?", note: "Market in the red? Waiting is a good decision too." },
    sinyal: { title: "Signals", short: "Entry price, loss limit and target.", note: "Price already far from the entry? Skip it. Dollar figures on signals use a $30,000 example account, not your own results." },
    risiko: { title: "Risk", short: "Work out a safe position size.", note: "High leverage does not improve your odds of winning." },
    news: { title: "News", short: "Why is price moving today?", note: "The Daily Brief is enough. Price can fall even on good news." },
    kalender: { title: "Calendar", short: "The times when price can jump.", note: "High-impact release coming? Wait until 15 to 30 minutes after it." },
    outlook: { title: "Outlook", short: "Where analysts think price may go.", note: "Condition not met yet? Do not enter." },
    terminal: { title: "Terminal", short: "Chart and direction for one coin.", note: "The score is not a win probability." },
    jurnal: { title: "Journal", short: "Log results, find your mistakes.", note: "+2R means a profit of twice the initial risk. -1R means the stop was hit." },
    academy: { title: "Academy", short: "Learn trading from the basics.", note: "Modules 1 to 6 are for VIP and trial. Modules 7 to 12 are for VVIP." },
  },
  marks: {
    radar: [
      { term: "Mood", text: "Risk-on means most coins rise." },
      { term: "Up vs down", text: "How many coins are green or red." },
      { term: "Tiles", text: "Bigger means busier." },
    ],
    sinyal: [
      { term: "Entry", text: "The price to get in." },
      { term: "Stop", text: "Your loss limit. Get out here." },
      { term: "Target", text: "Take profit here." },
    ],
    news: [
      { term: "Impact", text: "HIGH can move price strongly." },
      { term: "Assets", text: "Markets that may react." },
    ],
    kalender: [
      { term: "Release time", text: "Note the time." },
      { term: "Impact", text: "High means be careful." },
      { term: "Actual vs forecast", text: "A bigger gap means a wilder move." },
    ],
    outlook: [
      { term: "Bias", text: "Leaning up or down." },
      { term: "Levels", text: "Prices where the market often bounces." },
      { term: "Condition", text: "Wait for this first." },
    ],
    terminal: [
      { term: "Direction", text: "Bullish is up, bearish is down." },
      { term: "Timeframes", text: "The more agree, the clearer it is." },
      { term: "Levels", text: "R is a barrier, S is a floor." },
    ],
  },
  sample: {
    mood: "The market is risk-on", up: "210 up", down: "90 down", quickRisk: ["Capital", "Maximum loss"], quickCapital: "$1,000", quickLoss: "$10",
    newsTitle: "US inflation comes in above forecast, BTC falls 2%", newsMeta: "Today, 20:45",
    calTitle: "US CPI (inflation)", calTime: "20:30", high: "High", actual: "Actual", forecast: "Forecast", previous: "Previous", calA: "3.4%", calF: "3.2%", calP: "3.1%",
    horizon: "Weekly", outTitle: "BTC held below 51,500", outLevel: "Resistance 51,500 · Support 48,700", outIf: "If the 4-hour candle closes above 51,500, 53,000 is possible",
    target: "Target 52,000", entry: "Entry 50,000", stop: "Stop 49,000",
    capital: "Capital", risk: "Risk per trade", distance: "Stop distance", maxLoss: "Loss if the stop is hit", size: "Position size", before: "Drag and see the result. Before fees.",
    price: "Price", trade: "Trade", riskUsd: "Risk", result: "Result", total: "Total", badges: "Badges by number of modules passed",
  },
  glossary: [
    { term: "LONG", text: "A position that profits when price rises." },
    { term: "SHORT", text: "A position that profits when price falls." },
    { term: "Entry", text: "The price where you get into a trade." },
    { term: "Stop loss (SL)", text: "The price that closes the trade when the plan is wrong." },
    { term: "Take profit (TP)", text: "The price where you take profit." },
    { term: "Trailing stop", text: "A stop that follows a winning price and never moves back." },
    { term: "R", text: "A unit of initial risk. A profit of twice the initial risk is +2R." },
    { term: "Leverage", text: "Opening a position larger than your margin. It magnifies gains and losses." },
    { term: "Liquidation", text: "The exchange force-closes your position because the margin is almost gone." },
    { term: "Lot", text: "The size unit for forex and gold. For gold, 1 lot is usually 100 oz." },
    { term: "Funding", text: "A regular fee between longs and shorts that keeps the perpetual close to the spot price." },
    { term: "Support", text: "A price area where buyers often step in." },
    { term: "Resistance", text: "A price area where sellers often step in." },
    { term: "Bullish / bearish", text: "Leaning up / leaning down." },
    { term: "Timeframe", text: "How long one candle lasts, such as 15 minutes, 4 hours or 1 day." },
    { term: "CPI", text: "Consumer inflation data." },
    { term: "FOMC", text: "The US central bank meeting that sets interest rates." },
    { term: "FOMO", text: "Entering out of fear of missing out, not because of a plan." },
  ],
} as const satisfies Widen<typeof guideId>;
