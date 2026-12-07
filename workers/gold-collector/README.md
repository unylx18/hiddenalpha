# Gold continuous collector — deployment runbook

This is an internal market-data pilot, not the signal publisher. It does not place trades, modify the existing Supabase signal tables, or expose raw market prices over HTTP.

## Cloudflare Workers Builds (Free plan)
1. Sign in to Cloudflare and choose Compute / Workers & Pages. Connect GitHub, granting access only to `unylx18/hiddenalpha`.
2. Create a Worker named `hiddenalpha-gold-collector` with branch `research/gold-biquote-provider-probe` and root directory `workers/gold-collector`. Disable builds on other branches. Keep the full repository checkout because the worker imports shared modules.
3. No custom build command is required. Deploy command: `npx --yes wrangler@4.171.0 deploy`. The committed Wrangler config creates a SQLite-backed Durable Object, a singleton scheduler, and no public Worker endpoint.
4. Stay on the Workers Free plan. Do not enable a paid upgrade to overcome quotas. No API keys, database credentials, custom domain, or payment information should be necessary for this pilot.
5. Verify the CI workflow Gold continuous runtime verification passes before creating an active deployment. After deploying, check Cloudflare Worker logs for `gold-collector`, `session: ready`, recent lastTickAt and increasing latest M1 end timestamps. Wait for complete M5/H1/H4 UTC boundaries before evaluating those aggregations.

## Stop / rollback
Set GOLD_COLLECTOR_ENABLED to false in the config and deploy, or remove the scheduled trigger and disable the Worker. Do not delete the Durable Object namespace unless intentionally discarding its stored data. A stopped process must not be interpreted as a live signal engine. Check the logs for the disabled state and monitor account usage.

## Limitations
The 30-day evaluation does not begin with this deployment: only the data collector is running. Signal core integration, an authenticated internal data bridge, source/session continuity qualification, news gating, and complete lifecycle tests are still required. Cloudflare quotas are account-wide. A reconnect invalidates the partial bucket, and historical gaps are intentionally not synthesized. Confirm the provider's terms for any public-facing product before publishing derived data.
