#!/usr/bin/env bash
# Bundles supabase/functions/trend-engine/index.ts with its lib imports into one file for an MCP / dashboard deploy.
# Output: /tmp/trend-engine.bundle.js (deploy it as index.ts). The Supabase CLI can deploy index.ts directly instead.
set -euo pipefail
cd "$(dirname "$0")/.."
npx --yes esbuild@0.28.2 supabase/functions/trend-engine/index.ts --bundle --format=esm --platform=neutral \
  --target=es2022 --legal-comments=none --outfile=/tmp/trend-engine.bundle.js
echo "built /tmp/trend-engine.bundle.js ($(wc -c < /tmp/trend-engine.bundle.js) bytes)"
