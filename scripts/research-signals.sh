#!/usr/bin/env bash
# Signal-rule research (train / validation / holdout). See scripts/research-signals.ts.
set -euo pipefail
cd "$(dirname "$0")/.."
npx --yes esbuild@0.28.2 scripts/research-signals.ts --bundle --platform=node --format=esm --log-level=warning --outfile=/tmp/hiddenalpha-research.mjs
node --max-old-space-size=6144 /tmp/hiddenalpha-research.mjs "$@"
