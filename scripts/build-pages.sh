#!/usr/bin/env bash
set -euo pipefail

project_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$project_dir"

node_modules/.bin/vite build --config vite.pages.config.ts
mkdir -p dist-pages/workers dist-pages/wasm
node_modules/esbuild/bin/esbuild packages/audio-engine/src/local-separator.worker.ts \
  --bundle \
  --format=esm \
  --platform=browser \
  --target=es2022 \
  --outfile=dist-pages/workers/local-separator.js \
  --minify
cp node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm dist-pages/wasm/
touch dist-pages/.nojekyll
