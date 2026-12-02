# Hidden Alpha

Hidden Alpha is the trading-analysis module of the **Hidden Co** ecosystem: a
read-only market terminal that turns closed exchange candles into an explicit
market context (trend, momentum, volatility, structure, Alpha Score) and says
**NO TRADE** when data is missing, stale or ambiguous.

> Hidden Alpha does **not** place orders and holds no exchange trading keys.
> Bybit data is read from public endpoints only.

## Apps in this repository

| Route | Status | Notes |
|---|---|---|
| `/v2`, `/v2/scanner`, `/v2/risk`, `/v2/journal`, `/v2/portfolio` | Current | Stateless analysis, TradingView chart, local-first journal and portfolio, Discipline Check |
| `/`, `/signals`, `/markets`, `/scanner`, `/watchlist`, `/alerts`, `/performance`, `/tools` | Legacy | Database-backed signal pipeline; to be migrated into V2 |

Architecture and decisions: [`docs/hidden-alpha-v2-rebuild.md`](docs/hidden-alpha-v2-rebuild.md).
Security, cron and release gate: [`docs/operations.md`](docs/operations.md).

## Local development

```bash
npm ci
cp .env.example .env.local   # then fill in your own values; never commit them
npm run dev                  # http://localhost:3000/v2
```

Required server variables: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`,
`SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`. Optional: `HIDDENALPHA_ADMIN_USER_IDS`,
`OANDA_API_TOKEN`, `OANDA_ACCOUNT_ID`, `OANDA_ENV`.

## Verification

```bash
node --test scripts/*.test.mjs tests/*.test.mjs   # unit tests (Node 22.18+)
npx tsc --noEmit
npm run lint
npm run build
```

## Write endpoints

Every endpoint that writes shared market or signal data requires either
`Authorization: Bearer $CRON_SECRET` or an administrator session listed in
`HIDDENALPHA_ADMIN_USER_IDS`. See `docs/operations.md`.
