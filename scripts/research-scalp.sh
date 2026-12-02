#!/usr/bin/env bash
# Short-timeframe rule research (1m/5m/15m). See scripts/research-scalp.ts.
set -euo pipefail
cd "$(dirname "$0")/.."
npx --yes esbuild@0.28.2 scripts/research-scalp.ts --bundle --platform=node --format=esm --log-level=warning --outfile=/tmp/hiddenalpha-scalp.mjs
node --max-old-space-size=6144 /tmp/hiddenalpha-scalp.mjs "$@"
