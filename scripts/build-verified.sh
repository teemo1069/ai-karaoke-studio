#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ "${SITES_ENV_READY:-}" != "1" ]]; then
  exec "${script_dir}/sites-env.sh" -- "$0" "$@"
fi

command -v timeout || {
  echo "build-verified.sh requires GNU timeout." >&2
  exit 69
}

vinext="${SITES_PROJECT_ROOT}/node_modules/.bin/vinext"
if [[ ! -x "${vinext}" ]]; then
  echo "vinext is unavailable. Run npm run install:ci and wait for it to finish before building." >&2
  exit 69
fi

if [[ -z "${SITES_PROJECT_ROOT}" || "${SITES_PROJECT_ROOT}" == "/" ]]; then
  echo "Refusing to clean an invalid project root." >&2
  exit 69
fi
rm -rf -- "${SITES_PROJECT_ROOT}/dist" "${SITES_PROJECT_ROOT}/.next"

echo "Running bounded vinext build..."
timeout \
  --signal=TERM \
  --kill-after="${SITES_BUILD_KILL_AFTER:-10s}" \
  "${SITES_BUILD_TIMEOUT:-3m}" \
  "${vinext}" build

wasm_source="${SITES_PROJECT_ROOT}/node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.asyncify.wasm"
wasm_target="${SITES_PROJECT_ROOT}/dist/client/wasm/ort-wasm-simd-threaded.asyncify.wasm"
worker_builder="${SITES_PROJECT_ROOT}/node_modules/.bin/esbuild"
worker_source="${SITES_PROJECT_ROOT}/packages/audio-engine/src/local-separator.worker.ts"
worker_target="${SITES_PROJECT_ROOT}/dist/client/workers/local-separator.js"
if [[ ! -f "${wasm_source}" ]]; then
  echo "ONNX Runtime WebAssembly binary is unavailable." >&2
  exit 69
fi
if [[ ! -x "${worker_builder}" ]]; then
  echo "esbuild is unavailable for the browser AI Worker." >&2
  exit 69
fi
mkdir -p -- "$(dirname "${wasm_target}")"
cp -- "${wasm_source}" "${wasm_target}"
mkdir -p -- "$(dirname "${worker_target}")"
"${worker_builder}" "${worker_source}" \
  --bundle \
  --format=esm \
  --platform=browser \
  --target=es2022 \
  --outfile="${worker_target}"
find "${SITES_PROJECT_ROOT}/dist/server" -type f -name 'ort-wasm-*.wasm' -delete
