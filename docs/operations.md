# Hidden Alpha security & operations

## Access control
- `proxy.ts` sends guests on app/account pages to `/login`, returns 401 for guest calls to `/api/v2/*` and `/api/billing/checkout`, and 402 for `/api/v2/*` when the trial or plan has ended.
- `app/(app)/layout.tsx` repeats the check server-side and routes users to `/onboarding` or `/billing`.
- The database enforces it again: `ha_signals` is readable only by authenticated users for whom `public.ha_has_access()` is true. `subscriptions` and `payments` cannot be written by clients at all.

## Payments (Xendit)
- `POST /api/billing/checkout` records a `PENDING` payment with the service role, creates a Xendit invoice and returns its URL.
- `POST /api/billing/xendit/webhook` (configure in Xendit for Invoices: paid and expired):
  1. rejects requests without the exact `x-callback-token` (`XENDIT_CALLBACK_TOKEN`),
  2. re-fetches the invoice from Xendit with `XENDIT_SECRET_KEY` before trusting a PAID status,
  3. calls `ha_apply_paid_invoice`, which checks the amount and is idempotent (`already_applied`).
- Server-only secrets: `SUPABASE_SERVICE_ROLE_KEY`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN`. Never prefix them with `NEXT_PUBLIC_`.

## No order execution
Hidden Alpha is a signal and analysis terminal only. It never stores exchange API
keys and never places orders: subscribers execute on their own exchange. The old
Bybit testnet order route was removed on 3 Dec 2026 (see git history if a separate,
opt-in execution product is built later).

## Signal validity, status and follows
Every live signal is valid for 60 minutes (one 1h candle) after it is published
(`ha_signals.valid_until`, set by the `ha_signals_validity` trigger). If the entry is
not touched inside that window the signal becomes `EXPIRED` ("Tidak valid") and is
excluded from the track record. Once the entry is touched the status is `OPEN`
("On running") until TP, SL or the time exit.

Users execute on their own exchange. "Follow signal" (`public.signal_follows`) only
records that a user is taking the trade; the feed shows the follower count via
`ha_signal_follow_counts()`. Follows are allowed only while a live signal is
`PENDING`/`OPEN` and the user has access.

## Shadow forward test
Candidate rules run live but hidden in `public.ha_shadow_signals` (service role only); admins
see progress on `/admin` (`ha_shadow_summary()`: closed, average net R, profit factor, t).
`shadow-scan` runs in two modes: `hiddenalpha-shadow-scan` (minute 2 hourly, `slow`: SW4 swing
4h) and `hiddenalpha-shadow-fast` (every 5 minutes, `fast`: SC5 scalp 5m and IN15 intraday
15m). Rules and the promotion gate are pre-registered in `docs/signal-engine-replay.md`
(round 6). Nothing from shadow mode reaches customers until a rule passes the gate and the
owner approves the promotion.

## Privileged API routes
Signal writes require `Authorization: Bearer <CRON_SECRET>` or an administrator session listed in `HIDDENALPHA_ADMIN_USER_IDS`.

## Signal engines
Live signals are three engines, listed in `ha_private.settings` key `signal_engines`
(`trend-d1,swing-4h,intraday-15m`). Customers see all three. Nothing here is started by
GitHub Actions. The workflow that used to call `/api/cron/desk` is not on this branch;
`/api/cron/signals` is only a manual backup of the retired alpha-v1 scanner.

Supabase `pg_cron` calls Edge Functions (`ha_private.trigger_*` → `pg_net`). After
migration `20261204120000_ha_candle_close_watch.sql`:

| Job | When (UTC) | What |
|---|---|---|
| `hiddenalpha-signals-swing` | 00:01, 04:01, 08:01, 12:01, 16:01, 20:01 | Publish Swing 4 Jam entries on the closed 4h candle |
| `hiddenalpha-signals-intra` | minute 1, 16, 31, 46 | Publish Intraday entries on the closed 15m candle |
| `hiddenalpha-signals-watch` | every minute | 1-minute candles: fill, stop, breakeven, partial, trail |
| `hiddenalpha-trend-engine` | minute 5 of every hour | Daily channel exit, and new Trend entries in the first hour after 00:00 UTC |

A websocket cannot stay open on Vercel or inside a cron-invoked Edge Function. The
minute job reads the last closed 1-minute candle (high and low), so a stop is filled
at the stop price once that minute has closed, not at the next 4h scan. A wick that
prints and recovers inside the same second can still be missed; a always-on worker
would be required to do better, and this repo does not add one.

- `trend-d1`: 20-day breakout, stop 2×ATR14, breakeven after +1R, exit on the daily
  close beyond the 10-day channel. Rule: `docs/signal-engine-replay.md`.
- `swing-4h` / `intraday-15m`: entries as before; exits in `lib/trading/v2/exit-policy.ts`.
- `alpha-v1` (archived): unschedule `hiddenalpha-signal-scan` once none of its rows are OPEN.
  It is not what moves Swing stops.

Trigger `ha_private.signal_engine_guard` enforces the split for the service role: new `alpha-v1`
inserts are dropped, and `trend-d1` rows can only be written by requests that send the header
`x-engine: trend-d1`. Public track record (`ha_public_track_record`, `ha_public_engine_stats`)
reports per engine, so the archive never mixes into the live numbers.

Cron secrets live only in `ha_private.settings` and are checked by `ha_verify_cron_secret()`.

## Radar alerts (Telegram)
`pg_cron` job `hiddenalpha-radar-alerts` (every 10 minutes) calls the `radar-alerts` Edge Function.
Targets come from `ha_alert_targets()`: Telegram linked and `ha_has_access()`. Favourites sync
from the Radar star into `public.ha_watchlist`; settings in `public.ha_alert_prefs` (24h move
threshold, extreme funding, BTC ±5% market alert). Each alert key is claimed in
`public.ha_alert_log` through `ha_claim_alert()` so it goes out at most once per day per coin and
direction; the log is trimmed after 14 days by `hiddenalpha-alert-log-cleanup`. Without the
`TELEGRAM_BOT_TOKEN` secret the function returns `skipped` and sends nothing.

## Validation
```bash
npm ci
npm test
npx tsc --noEmit
npm run lint
npm run build && npm run test:http
```

**Release gate:** production deploys need explicit owner approval. Do not claim profitable signals, live-trading readiness or a passing build without CI evidence.
