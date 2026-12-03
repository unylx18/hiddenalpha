# Signal engine replay (2 Dec 2026)

Reproduce: `./scripts/replay-signals.sh 30` (needs network access to Bybit).

The replay runs the production pipeline (stateless analysis, signal plan,
portfolio selection, 5m lifecycle) at every closed 15m bar from 2 Nov to 2 Dec
2026 on 12 Bybit USDT perpetuals. No look-ahead. Fees: taker 0.055% per side.
Funding and slippage are ignored, so real results are slightly worse.

| Rules | Trades | Win rate | Net R (before fees) | Net R (after fees) | Max drawdown | Worst same-candle losses |
|---|---|---|---|---|---|---|
| Old: 15m + 1h, no filter | 1667 | 36.5% | -57.6 | -382.7 | -140.5R | 7 |
| 15m + 1h, HTF not opposed, cap 2 | 514 | 35.8% | -26.9 | -131.3 | -38.2R | 2 |
| 15m + 1h, HTF strict, no cap | 1039 | 37.6% | -3.9 | -178.4 | -78.8R | 8 |
| 15m + 1h, HTF strict, cap 2 | 320 | 37.5% | +2.5 | -50.1 | -17.6R | 2 |
| 1h only, no filter | 508 | 39.0% | +2.1 | -46.0 | -62.2R | 7 |
| **1h only, HTF (4h) strict, cap 2 (live default)** | 103 | 42.7% | +12.1 | +4.0 | -9.5R | 2 |

## What this means

- The old rules lost money. Before fees they were slightly negative; after fees
  they lost about 0.23R per trade because 15m stops are tight (~0.4%) and two
  taker fills cost ~0.2R.
- The higher-timeframe filter plus the two-per-side cap mainly cut risk: max
  drawdown fell from -140R to -9.5R and correlated stop-outs from 7-8 per candle
  to at most 2.
- The live default is the only variant above zero after fees, but +4R over 103
  trades is about +0.04R per trade. That is break-even within noise, and it was
  picked as the best of six variants on the same data. **It is not evidence of
  an edge.** Treat the feed as experimental until a walk-forward test on unseen
  months stays positive after fees.

## Walk-forward test (2 Dec 2026)

The live rules were picked on 2 Nov – 2 Dec. To check whether they hold on data
they were **not** tuned on, the same replay ran on the two months before:
`./scripts/replay-signals.sh 30 30` and `./scripts/replay-signals.sh 30 60`.

| Window (live default: 1h, HTF strict, cap 2) | Trades | Win rate | Net R before fees | Net R after fees | Max drawdown |
|---|---|---|---|---|---|
| 2 Nov – 2 Dec (tuning window) | 103 | 42.7% | +12.1 | +4.0 | -9.5R |
| 3 Oct – 2 Nov (unseen) | 105 | 40.0% | +3.8 | **-8.6** | -9.0R |
| 3 Sep – 3 Oct (unseen) | 109 | 35.8% | -8.1 | **-18.8** | -17.6R |

### Conclusion

**The signal rules have no demonstrated edge.** On unseen data they lose after
fees in both months (about -0.08R and -0.17R per trade). Before fees they are
roughly break-even, so taker fees (~0.1R per trade) are enough to make them
negative. The filters still do their job of limiting damage: drawdowns stay far
below the old rules and correlated stop-outs stay at 1-2 per candle.

Implications for the product:
- Do not market the feed as profitable signals. The landing page headlines no
  win rate until 50 live signals have closed, and /track-record shows every one.
- Sell the terminal on risk control, discipline and transparency first.
- Ideas worth testing next (each needs its own walk-forward run, not a re-tune on
  the same months): limit entries to pay maker instead of taker fees, a minimum
  stop distance so fees are a smaller share of R, and trading only in the
  direction of the daily trend.

## Rule research, 1 year (2 Dec 2026)

Harness: `scripts/research-signals.sh` (12 symbols, 15m Bybit candles
2025-11-12 → 2026-12-02). Splits by signal time: **train** 4 Dec 2025 – 2 Jun 2026,
**validation** 2 Jun – 31 Aug 2026, **holdout** 31 Aug – 29 Nov 2026 (not opened).
Fees: taker 0.055%, maker 0.02%, +0.02% slippage on stops; same-candle stop/target
counts as a loss. Pass rule was fixed before running (see the script header).

### Round 1 (15 variants, 1h signals)

| Variant | Train n | Train avg net R | Train PF | Valid n | Valid avg net R |
|---|---|---|---|---|---|
| A0 live engine (baseline) | 610 | -0.063 | 0.90 | 392 | -0.136 |
| A1 stop ≥ 1.25 ATR | 539 | -0.054 | 0.91 | 350 | -0.069 |
| A2 + daily trend | 389 | -0.053 | 0.92 | 310 | -0.181 |
| A3 daily trend + stop 1.25 | 342 | -0.035 | 0.94 | 266 | -0.113 |
| A4 A3 + limit entry | 291 | -0.071 | 0.89 | 225 | -0.066 |
| B1 4h Donchian20, 1.5 ATR, 2R | 114 | -0.218 | 0.65 | 88 | +0.052 |
| B2 … 3R | 105 | -0.176 | 0.72 | 73 | +0.151 |
| B3 … 2 ATR, 2R | 99 | -0.145 | 0.72 | 72 | +0.181 |
| B4 Donchian55 | 84 | -0.262 | 0.61 | 67 | +0.053 |
| B5 B1 + limit | 109 | -0.214 | 0.67 | 73 | -0.011 |
| C1 RSI35 pullback, 2R | 167 | +0.075 | 1.12 | 149 | -0.106 |
| C2 … 1.5R | 181 | +0.064 | 1.11 | 158 | -0.015 |
| C3 RSI40 | 244 | -0.035 | 0.95 | 204 | -0.208 |
| C4 RSI30 | 119 | +0.130 | 1.21 | 89 | -0.091 |
| C5 C1 + limit | 142 | +0.084 | 1.13 | 117 | -0.049 |

**No variant passed.** The live engine loses after fees across the whole year
(≈ -0.06 to -0.14R per trade). Breakouts lost in the first half and won in the
second; pullbacks did the opposite: regime-dependent, not an edge.

### Round 2 (daily trend following, registered after round 1)

| Variant | Train n | Train avg net R | Valid n | Valid avg net R |
|---|---|---|---|---|
| D1 daily Donchian20 + BTC regime, 3R | 11 | +0.047 | 7 | -0.216 |
| D2 … 2R | 12 | +0.140 | 10 | +0.261 |
| D3 no regime, 3R | 12 | -0.138 | 9 | +0.051 |
| D4 EMA20/50 cross | 0 | — | 1 | — |

Fees fall to ~0.01R per trade, but with a 2-per-side cap and 20-day holds there
are only ~10 trades per half year: **too few to conclude anything**. D2 is
positive in both windows on 22 trades, which is well within luck.

### Decision

- No rule earned a place in the live engine; the holdout stays unopened for a
  future finalist.
- The only clean test left is **forward testing**: run D2 (and the live engine)
  in shadow mode, recorded but not shown to customers, until ≥ 50 closed signals.
- Until a rule passes, present signals as experimental setups, not as an edge.

### Round 3: short timeframes (1m / 5m / 15m), maker-first execution

Harness: `scripts/research-scalp.sh`. Limit entries and limit take-profits (maker
0.02%), market stops (taker 0.055% + 0.02–0.03% slippage), stop floors of
0.4–0.8% of price so fees are a smaller share of R. History: 15m and 5m 180 days
(12 symbols), 1m 60 days (6 most liquid). Split 50% train / 25% validation / 25%
holdout. Pass rule: train ≥ 300 trades, avg net R > 0, PF > 1.1; validation ≥ 150
trades, avg net R > 0.

Avg net R per trade (after fees), train / validation:

| Rule | 15m | 5m | 1m |
|---|---|---|---|
| E1 Bollinger reversion, flat 1h, stop ≥ 0.4% | -0.173 / -0.042 | -0.213 / -0.152 | -0.214 / -0.152 |
| E2 … stop ≥ 0.7% | -0.146 / +0.026 | -0.080 / -0.088 | -0.112 / -0.033 |
| F1 volume breakout with 1h trend, 1.5R | -0.222 / -0.095 | -0.225 / -0.238 | -0.243 / -0.229 |
| F2 … stop ≥ 0.8%, 2R | -0.192 / -0.059 | -0.149 / -0.143 | -0.155 / -0.134 |
| G1 VWAP pullback in 1h trend, 1.5R | -0.081 / -0.044 | -0.178 / -0.173 | -0.292 / -0.123 |
| G2 … stop ≥ 0.7%, 2R | -0.040 / -0.008 | -0.097 / -0.097 | -0.151 / -0.097 |

**All 18 failed.** Gross expectancy before fees is between about -0.10R and
+0.13R; fees alone cost 0.10–0.22R per trade on these timeframes, so every rule is
negative after costs. This matches the 15m result from November and is the
expected outcome for retail-cost intraday technical rules on liquid perpetuals.

### Overall (37 rules, 3 rounds)

No rule has a demonstrated edge after costs. Short timeframes are worse than
long ones because fees are a larger share of each trade's risk. Further
indicator variations would be data mining. The research avenues still worth a
pre-registered test are different **information**, not different indicators:
funding-rate extremes, open-interest changes and liquidation cascades on Bybit,
plus forward (shadow) testing of the daily trend rule D2.

### Round 4: positioning data (funding, open interest, liquidation flushes)

Same 1h harness, splits and costs as round 1, **plus funding**: every settlement
a position is held through is charged (longs pay positive rates) or credited.
Data: Bybit funding history (8h) and hourly open interest for all 12 symbols.
Bybit publishes no liquidation history, so "flush" = a 1h candle ≥ 2.5 ATR
while open interest falls ≥ 2% (the usual research proxy). Pass rule, fixed
before running: train ≥ 60 trades, avg net R > 0, PF > 1.15; validation ≥ 30
trades, avg net R > 0.

| Rule | Train n | Train avg net R | Train PF | Valid n | Valid avg net R | Valid PF |
|---|---|---|---|---|---|---|
| F1 funding z ≥ 2 fade after 1h EMA20 cross, 2R | 80 | +0.027 | 1.05 | 46 | +0.061 | 1.13 |
| F2 funding z ≥ 2.5 fade, 2R | 33 | -0.020 | 0.96 | 20 | +0.207 | 1.52 |
| F3 funding ≥ 0.03%/8h fade, 2R | 13 | -0.256 | 0.64 | 1 | — | — |
| O1 price +3% & OI +8% in 24h, fade breakdown, 2R | 45 | +0.045 | 1.09 | 16 | -0.223 | 0.64 |
| O2 price +5% & OI +12%, 2R | 8 | +0.875 | 4.39 | 3 | -1.029 | 0.00 |
| L1 flush fade 2.5 ATR & OI -2%, 1.5R | 77 | -0.439 | 0.49 | 33 | -0.233 | 0.68 |
| L2 … 2R | 77 | -0.323 | 0.63 | 32 | -0.212 | 0.74 |
| L3 flush 3.5 ATR & OI -3%, 1.5R | 17 | -0.560 | 0.36 | 8 | -0.757 | 0.19 |

**No rule passed.** The only lead is **F1 (fading extreme funding)**: it is the
first rule in four rounds that is positive after fees and funding in *both*
train and validation with a usable sample (126 trades). But the edge is small
(+0.03 to +0.06R per trade, PF 1.05–1.13) and statistically indistinguishable
from zero (t ≈ 0.4). Flush-fading loses heavily: stops sit close to a volatile
extreme, so fees alone cost ~0.2R per trade.

Running total: 45 rules over 4 rounds, none passed. The holdout is still unused.
Next honest step: forward-test F1 and D2 in shadow mode (recorded, not shown to
customers) until each has ≥ 50 live closed signals.

## Round 5: trend following on 30 symbols × ~6 years (pre-registration, 3 Dec 2026)

Written **before** looking at real-data results. Harness: `scripts/research-trend.ts`
(self-contained, `node --experimental-strip-types`).

Why: the literature's most robust crypto effect is time-series momentum, whose profit
comes from a few large trends. Rounds 1-4 capped winners at 1.5-3R and had only
12 symbols × 1 year, so they could neither capture nor detect it.

- Universe: 30 large Bybit USDT perpetuals (survivorship-biased toward longs; noted).
- Data: 1h candles and funding from June 2020.
- Splits: train 2021-01-01 → 2024-01-01, validation → 2025-07-01, holdout → data end
  (opened once, for at most two finalists).
- 11 variants: T1–T6 (daily/4h breakouts with channel or chandelier trailing exits,
  regime filter, half-off at 2R), V1–V2 (volatility breakout, entry after a 1h close
  above open + 0.5 × yesterday's range, exit at day end), X1–X2 (weekly top-3 by 28-day
  return, long-only and long/short), F1 (funding fade, re-tested on the wide sample).
- Pass rule: train n ≥ 150, avg net R > 0.05, PF > 1.2; validation n ≥ 75, avg net
  R > 0, PF > 1.1; train+validation t ≥ 2.5. Holdout: avg net R > 0 and PF > 1.1.
- Costs: taker 0.055% + 0.02% slippage on entries and stop exits, maker 0.02% on limit
  targets, all funding settlements while open. Entries at the next 1h open.

**Null calibration.** Before touching real data, the simulator ran on 10 synthetic
random-walk datasets (110 variant runs). Gross R was centred on zero, net R ≈ −costs,
and **0 of 110 runs passed**. Two bugs were found this way and fixed first: a weak
test RNG that produced patterned "trends", and a fill-bar rule for V that was biased
by about +0.07R; V now enters only after a 1h close beyond the trigger.

### Round 5 results (29 symbols; TON had no data on this endpoint)

Data end 2026-11-22. Avg net R per trade after fees, slippage and funding.

| Rule | Train n | Train avg net R | Train PF | Valid n | Valid avg net R | Valid PF | t (all) | Pass |
|---|---|---|---|---|---|---|---|---|
| T1 Turtle 20d / 10d channel | 206 | +0.179 | 1.35 | 152 | +0.060 | 1.12 | 1.14 | no |
| T2 T1 long-only | 107 | +0.317 | 1.52 | 78 | +0.265 | 1.47 | 1.45 | no |
| T3 20d breakout, chandelier 3 ATR | 232 | +0.111 | 1.35 | 179 | −0.071 | 0.79 | 0.66 | no |
| T4 4h 55-bar, chandelier | 1138 | +0.013 | 1.04 | 666 | +0.033 | 1.10 | 0.84 | no |
| T5 T3 + BTC regime + EMA200 | 170 | +0.183 | 1.66 | 139 | −0.109 | 0.69 | 0.88 | no |
| T6 T5, half off at 2R | 170 | +0.172 | 1.62 | 139 | −0.102 | 0.71 | 0.94 | no |
| V1 vol breakout long-only | 681 | +0.063 | 1.18 | 415 | +0.015 | 1.04 | 1.29 | no |
| V2 vol breakout both sides | 1423 | −0.014 | 0.96 | 865 | +0.011 | 1.03 | −0.22 | no |
| X1 weekly top-3 long | 281 | +0.059 | 1.20 | 198 | +0.045 | 1.16 | 1.23 | no |
| X2 weekly top-3 / bottom-3 | 603 | +0.042 | 1.17 | 388 | +0.014 | 1.05 | 1.24 | no |
| F1 funding fade (wide sample) | 1193 | −0.024 | 0.95 | 744 | +0.010 | 1.02 | −0.43 | no |

**No rule passed.** The holdout stays closed.

**Does the entry add anything? (random-entry benchmark).** For the five best rules the
same stops and exits were run with entries on random days at the same frequency
(40 runs each, train + validation):

| Rule | Real avg net R | Random median | Real beats random | Without best 5 trades |
|---|---|---|---|---|
| T2 | +0.295 | +0.183 | 27/40 | −0.058 |
| T1 | +0.128 | +0.050 | 31/40 | −0.054 |
| X1 | +0.054 | +0.029 | 31/40 | +0.003 |
| T5 | +0.052 | +0.007 | 31/40 | −0.032 |
| T3 | +0.032 | +0.031 | 21/40 | −0.032 |

Random long entries with a trailing exit already earn most of what the rules earn.
The positive numbers come from being long large caps that survived 2021-2025 and
letting winners run, i.e. market drift plus survivorship, not from the entry signal.
Every rule turns negative without its 3-5 best trades.

**F1 is dead.** On ~1,900 trades across 29 symbols and 5 years it is ≈ 0 R per trade;
the round 4 lead (126 trades) was noise. The shadow forward test of F1 can be stopped.

### Overall after 5 rounds (56 rules)

No rule shows an edge over costs that survives validation and beats a random-entry
benchmark. Price-pattern and positioning rules on Bybit perpetuals at retail costs
are not a source of demonstrable alpha in this data. What remains defensible:
- risk-controlled trend participation (long bias, trailing exits) behaves like
  market exposure with smaller drawdowns, not like an edge, and must be presented
  that way;
- genuinely different information (order-flow / order-book imbalance, cross-venue
  basis, liquidation feeds) would need tick-level data and a new pre-registered round.

Data snapshot: `snap_qnXvaVjg0mOVh1z1ATtJ3YPzWCME` (7 days).

### Round 5 holdout decision (pre-committed 3 Dec 2026, before running)

Requested: replace the live engine with a better method. No round-5 rule passed the
pre-registered bar, so the holdout is used once, as a deployment gate, for the two
trend rules that were positive in both train and validation:
- candidates: **T1** (Turtle 20d/10d, both sides) and **T2** (T1 long-only);
- a candidate may go live only if holdout avg net R > 0 **and** PF > 1.1;
- if both pass, T1 is chosen (works in both directions; the holdout period is mostly a
  falling market); if neither passes, automatic signals are paused instead of replaced.

## Round 6: forward test of more frequent rules (pre-registration, 3 Dec 2026)

The live engine (trend-d1) gives about 7 signals a month. To find out whether anything more
frequent can be sold honestly, three rules run live in shadow mode (hidden from customers,
`public.ha_shadow_signals`, Edge Function `shadow-scan`). The rules are frozen copies of the
research versions; nothing is tuned on forward data.

| Id | Category | Rule | Backtest (after costs) | Expected frequency |
|---|---|---|---|---|
| SW4 | Swing 4 jam | Round 5 T4: 55-bar 4h breakout, stop 3 ATR(4h), chandelier trail 3 ATR, 29 symbols, max 5 per side | train +0.013R, validation +0.033R (≈ break-even) | ~30 / month |
| IN15 | Intraday 15m | Round 3 G2 on 15m: VWAP pullback in the 1h EMA50 trend, limit entry, stop ≥ 0.7% / 1.5 ATR, 2R, 12 symbols | train −0.040R, validation −0.008R | tens / month |
| SC5 | Scalp 5m | Round 3 G2 on 5m, same parameters | train −0.097R, validation −0.097R | many / month |

Costs as in the research: taker 0.055%, maker 0.02%, +0.02% slippage on stops, plus every
funding settlement while open.

**Promotion gate (fixed before any forward data):** a rule may become a customer-facing
category only after ≥ 50 closed shadow trades with average net R > 0 **and** profit factor
≥ 1.1. A rule with no edge passes "average > 0 after 50 trades" about half the time by luck,
which is why the profit-factor bar is added; the admin page also shows the t-statistic
(t ≥ 2 = unlikely to be luck). Prior from the backtests: SC5 and IN15 are expected to fail,
SW4 is expected to land near zero.
