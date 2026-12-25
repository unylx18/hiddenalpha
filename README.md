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
| `/login`, `/signup` | Guests | Email + password, magic link. Google appears only when `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` is `true` (and Google is enabled in Supabase Auth) |
| `/terms`, `/privacy`, `/risk-disclosure` | Public | Legal drafts, **review with a lawyer before launch** |
| `/onboarding`, `/billing`, `/reset-password` | Signed in | 3-step setup; plan picker (monthly first), manual transfer, optional Xendit checkout |
| `/terminal`, `/signals`, `/radar`, `/risk`, `/journal`, `/portfolio` | Signed in. Radar and signal results stay open without a plan; the rest needs a trial or paid plan | The app |
| `/api/v2/*` | Signed in + trial or paid plan | 401 for guests, 402 when access has ended |
| `/api/billing/checkout` | Signed in | Creates a Xendit invoice when `XENDIT_SECRET_KEY` is set. Hidden otherwise |
| `/api/billing/xendit/webhook` | Xendit callback token | Verifies, re-fetches the invoice, applies it idempotently |

Old `/v2/*` and legacy URLs redirect (see `next.config.ts`). Access rules live in
`proxy.ts` + `lib/auth/routes.ts` and are enforced again in the database by RLS
(`ha_has_access()`).

## Accounts and billing

- A new account is **free**: Radar and the signal results log. It gets no automatic VIP.
- **VIP codes** are admin coupons (`free_days`). Up to 7 days of VIP counts as a try-out and is redeemed through
  `/api/redeem` → `ha_redeem_trial_code`: once per email and per device in 30 days. Share `/signup?kode=CODE`.
- A friend who signs up with a referral link gets **3 days** (`REFERRAL_TRIAL_HOURS` / `ha_private.referral_trial_hours()`, via `ha_claim_trial`).
  The referrer gets 30 VIP days the first time that friend pays. The referral row is stored
  even if the trial has not started yet, then applied when the trial is granted.
- Plans: VIP Monthly Rp149.000, VIP Yearly Rp1.490.000, plus VVIP (`lib/billing/plans.ts`).
  The plan picker opens on Monthly. No auto-renewal.
- Checkout is manual (QRIS, bank, USDT). Submitting proof can keep VIP open for 2 hours
  while an admin verifies it, at most once every 7 days, and only when access would
  otherwise end inside that window. If `XENDIT_SECRET_KEY` and `SUPABASE_SERVICE_ROLE_KEY`
  are set, VIP also gets an instant Xendit checkout button.
- Schema starts at `supabase/migrations/20261202072404_ha_accounts_subscriptions.sql`.
  `20261224140000_ha_trial_referral_grace.sql` adds the grace window; `20261225120000_ha_vip_codes.sql` replaces the automatic trial with VIP codes.

## Premium codes (owner)

Codes like `HA-7KQ2-M9XP-4TRW` give VIP for 1 month, 1 year or permanently.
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
Google button: set `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED=true` only after Google is enabled in Supabase → Authentication → Providers. Leave it unset to show email and magic link only.
For Xendit: `SUPABASE_SERVICE_ROLE_KEY`, `XENDIT_SECRET_KEY`, `XENDIT_CALLBACK_TOKEN`. Without the Xendit key, billing stays manual-only.
WhatsApp on the payment page: `NEXT_PUBLIC_SUPPORT_WHATSAPP`. Telegram connect: `NEXT_PUBLIC_TELEGRAM_BOT_USERNAME`.
Add `http://localhost:3000/auth/callback` to Supabase → Authentication → URL Configuration → Redirect URLs.

## Verification

```bash
npm test                 # unit tests (Node 22.18+)
npx tsc --noEmit
npm run lint
npm run build && npm run test:http   # built-server smoke: public pages, auth gate, redirects
```

Operations and security: [`docs/operations.md`](docs/operations.md).
