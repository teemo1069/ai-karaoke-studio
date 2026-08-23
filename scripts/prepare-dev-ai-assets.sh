#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
project_root="$(cd "${script_dir}/.." && pwd)"
worker_builder="${project_root}/node_modules/.bin/esbuild"
worker_source="${project_root}/packages/audio-engine/src/local-separator.worker.ts"
worker_target="${project_root}/public/workers/local-separator.js"
wasm_source="${project_root}/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm"
wasm_target="${project_root}/public/wasm/ort-wasm-simd-threaded.asyncify.wasm"

if [[ ! -x "${worker_builder}" || ! -f "${wasm_source}" ]]; then
  echo "Local AI development assets are unavailable. Run npm run install:ci first." >&2
  exit 69
fi

mkdir -p -- "$(dirname "${worker_target}")" "$(dirname "${wasm_target}")"
"${worker_builder}" "${worker_source}" \
  --bundle \
  --format=esm \
  --platform=browser \
  --target=es2022 \
  --outfile="${worker_target}"
cp -- "${wasm_source}" "${wasm_target}"
