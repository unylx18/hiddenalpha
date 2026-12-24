#!/usr/bin/env bash
# Bundles lib/splash/film.ts and the Geist font into the Android app's splash.html.
set -euo pipefail
cd "$(dirname "$0")/.."
out=android/app/src/main/assets; tmp=$(mktemp -d)
npx --yes esbuild@0.28.2 android/splash/main.ts --bundle --minify --target=chrome70 --log-level=warning --outfile="$tmp/main.js"
npm pack geist@1 --silent --pack-destination "$tmp" >/dev/null
tar -xzf "$tmp"/geist-*.tgz -C "$tmp"
cp "$(find "$tmp/package" -name 'Geist-SemiBold.woff2' | head -1)" "$out/geist.woff2"
{ printf '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>@font-face{font-family:Geist;src:url(geist.woff2);font-weight:400 700}html,body{margin:0;height:100%%;background:#03090f;overflow:hidden}canvas{display:block;width:100vw;height:100vh}</style><canvas></canvas><script>'; cat "$tmp/main.js"; printf '</script>\n'; } > "$out/splash.html"
rm -rf "$tmp"; ls -l "$out"
