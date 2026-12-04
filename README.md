# Hidden Alpha

Hidden Alpha is the trading module of the **Hidden Co** ecosystem: a paid crypto
trading terminal with rule-based signals (entry, TP1/TP2, stop loss, leverage),
a risk manager with a Discipline Check, a journal and portfolio analytics.

> Hidden Alpha does **not** place orders for subscribers or hold their funds.
> Market data comes from public Bybit endpoints (and OANDA for forex charts).

## Routes

| Route | Access | Notes |
|---|---|---|
| `/` | Public (signed-in users go to `/terminal`) | Landing page, live track record, pricing, FAQ |
| `/login`, `/signup` | Guests | Email + password, magic link, Google |
| `/terms`, `/privacy`, `/risk-disclosure` | Public | Legal drafts, **review with a lawyer before launch** |
| `/onboarding`, `/billing`, `/reset-password` | Signed in | 3-step setup; plan, Xendit checkout, payment history |
| `/terminal`, `/signals`, `/scanner`, `/risk`, `/journal`, `/portfolio` | Signed in + trial or paid plan | The app |
| `/api/v2/*` | Signed in + trial or paid plan | 401 for guests, 402 when access has ended |
| `/api/billing/checkout` | Signed in | Creates a Xendit invoice |
| `/api/billing/xendit/webhook` | Xendit callback token | Verifies, re-fetches the invoice, applies it idempotently |

Old `/v2/*` and legacy URLs redirect (see `next.config.ts`). Access rules live in
`proxy.ts` + `lib/auth/routes.ts` and are enforced again in the database by RLS
(`ha_has_access()`).

## Accounts and billing

- Every new account gets a 7-day trial (`ha_handle_new_user` trigger).
- Plans: Pro Monthly Rp149.000, Pro Yearly Rp1.490.000 (`lib/billing/plans.ts`).
  No auto-renewal: the user pays a Xendit invoice per period; paying early stacks time.
- Schema: `supabase/migrations/20261202072404_ha_accounts_subscriptions.sql`.

## Premium codes (owner)

Codes like `HA-7KQ2-M9XP-4TRW` give Pro for 1 month, 1 year or permanently.
Users redeem them on `/billing` or `/account`.

- Make yourself admin once (Supabase → SQL Editor):
  `insert into ha_private.admin_emails (email) values ('you@example.com');`
- Then create and track codes at `/admin`, or straight from the SQL editor:
  `select * from ha_create_promo_codes('lifetime', 5, 1, null, 'giveaway');`
  (kind: `monthly` | `yearly` | `lifetime`; count; max uses per code; expiry in days or null; note)

## Signals

Live signals are written by Supabase Edge Functions on `pg_cron`, not by
GitHub Actions and not by `/api/cron/signals` (that route is only a backup of
the retired scanner). Swing entries run one minute after each 4h close,
intraday entries one minute after each 15m close, and a minute job watches
stops on the last closed 1-minute candle. See [`docs/operations.md`](docs/operations.md).
The research replay in [`docs/signal-engine-replay.md`](docs/signal-engine-replay.md)
shows **no proven edge yet**; do not market signals as profitable.

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your own values; never commit them
npm run dev                  # http://localhost:3000
```

Required: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
For payments: `SUPABASE_SERVICE_ROLE_KEY`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN`.
Add `http://localhost:3000/auth/callback` to Supabase → Authentication → URL Configuration → Redirect URLs.

## Verification

```bash
npm test                 # unit tests (Node 22.18+)
npx tsc --noEmit
npm run lint
npm run build && npm run test:http   # built-server smoke: public pages, auth gate, redirects
```

Operations and security: [`docs/operations.md`](docs/operations.md).
