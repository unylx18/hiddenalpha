# FX & Gold Research V1

This is an on-demand, read-only research scanner, not a scheduled shadow engine or a live signal publisher. Crypto tables, Telegram, and strategy remain unchanged. XAU_USD is a separate broker instrument, never XAUUSDT.

Server-only environment variables in .env.local (do not commit values):
- OANDA_PRACTICE_TOKEN
- OANDA_PRACTICE_ACCOUNT_ID
- TRADING_ECONOMICS_API_KEY

Use only practice data and confirm instrument availability and data distribution rights. No order endpoints are called. Trading Economics calendar data covers selected countries only. Missing/stale data blocks candidates; a successful response is not proof of exhaustive news coverage. No API key = a clearly labelled, time-limited partial official BLS/Fed December 2026 schedule snapshot (verified 4 Dec 2026) and official calendar links; after expiry, unavailable. Snapshot never clears the news gate. No forecasts or actuals invented. Impact labels are research classifications. No fake releases, prices, or results.

Candidate hypothesis: 20 completed M15 bar breakout in direction of SMA50, 1.5 ATR stop, 2R target, spread at candle close <=15% of risk distance. This is not a tested execution model. Before shadow scheduling: historical bid/ask backtest, slippage, swap, session/holiday calendar, out-of-sample and walk-forward tests, full news coverage, persistent immutable ledger. Before publishing: forward test and review. No alerts or capital are committed by this feature.

Provider references:
https://developer.oanda.com/rest-live-v20/pricing-ep/
https://docs.tradingeconomics.com/economic_calendar/country/
https://www.bls.gov/schedule/
