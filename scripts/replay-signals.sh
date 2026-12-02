#!/usr/bin/env bash
# Replays the live signal engine over recent Bybit history. Usage: ./scripts/replay-signals.sh [days] [offsetDays]
set -euo pipefail
cd "$(dirname "$0")/.."
npx --yes esbuild@0.28.2 scripts/replay-signals.ts --bundle --platform=node --format=esm --log-level=warning --outfile=/tmp/hiddenalpha-replay.mjs
node /tmp/hiddenalpha-replay.mjs "${1:-7}" "${2:-0}"
