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
`pg_cron` job `hiddenalpha-shadow-scan` (minute 2 of every hour) calls the
`shadow-scan` Edge Function. It runs candidate rules F1 (funding fade, 1h) and D2
(daily breakout + BTC regime) on live data and writes to `public.ha_shadow_signals`,
which customers cannot read. Admins see progress on `/admin` (`ha_shadow_summary()`).
A rule is only promoted to live signals after ≥ 50 closed shadow trades with a
positive average net R (after fees and funding).

## Privileged API routes
Signal writes require `Authorization: Bearer <CRON_SECRET>` or an administrator session listed in `HIDDENALPHA_ADMIN_USER_IDS`.

## Signal scanner
`pg_cron` job `hiddenalpha-signal-scan` calls the `signals-scan` Edge Function every 5 minutes. Its shared secret lives only in `ha_private.settings` and is checked by `ha_verify_cron_secret()`. The old GitHub Actions desk cron has been removed.

## Validation
```bash
npm ci
npm test
npx tsc --noEmit
npm run lint
npm run build && npm run test:http
```

**Release gate:** production deploys need explicit owner approval. Do not claim profitable signals, live-trading readiness or a passing build without CI evidence.
