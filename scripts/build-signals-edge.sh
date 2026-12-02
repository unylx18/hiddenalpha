#!/usr/bin/env bash
# Bundles the signal engine into one file for the Supabase Edge Function.
set -euo pipefail
cd "$(dirname "$0")/.."
npx --yes esbuild@0.28.2 supabase/functions/signals-scan/source.ts --bundle --format=esm --platform=neutral \
  --target=es2022 --minify --legal-comments=none --outfile=supabase/functions/signals-scan/bundle.js
echo "built supabase/functions/signals-scan/bundle.js ($(wc -c < supabase/functions/signals-scan/bundle.js) bytes)"
