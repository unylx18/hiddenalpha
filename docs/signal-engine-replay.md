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
