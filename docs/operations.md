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

## Privileged API routes
Signal writes and order execution require `Authorization: Bearer <CRON_SECRET>` or an administrator session listed in `HIDDENALPHA_ADMIN_USER_IDS`. Order execution is testnet-only unless `BYBIT_ENV=mainnet` **and** `HIDDENALPHA_ALLOW_LIVE_TRADING=true`.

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
