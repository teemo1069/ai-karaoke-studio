import * as ort from "onnxruntime-web/webgpu";
import { CONSTANTS, DemucsProcessor, type SeparationResult } from "demucs-web";
import { encodeStereoWav, mixInstrumental } from "./local-audio";
import {
  LOCAL_MODEL_CACHE,
  LOCAL_MODEL_URL,
  type LocalSeparatorRequest,
  type LocalSeparatorResponse,
} from "./local-separator-protocol";

const scope = globalThis as unknown as {
  crossOriginIsolated?: boolean;
  origin?: string;
  location?: WorkerLocation;
  navigator: Navigator;
  caches?: CacheStorage;
  onmessage: ((event: MessageEvent<LocalSeparatorRequest>) => void) | null;
  postMessage(message: LocalSeparatorResponse, transfer?: Transferable[]): void;
};

let processor: DemucsProcessor | null = null;
let initializing: Promise<void> | null = null;
let activeRequestId = "";
let assetBaseUrl = "";

scope.onmessage = (event) => {
  const request = event.data;
  if (request.type === "initialize") {
    assetBaseUrl = request.assetBaseUrl || assetBaseUrl;
    void initialize(request.backendPreference).catch((error) => postError(error));
    return;
  }
  void separate(request).catch((error) => postError(error, request.requestId));
};
scope.postMessage({ type: "booted" });

async function initialize(backendPreference: "auto" | "webgpu" | "wasm" = "auto"): Promise<void> {
  if (processor) return;
  if (initializing) return initializing;
  initializing = (async () => {
    const hardwareConcurrency = scope.navigator.hardwareConcurrency || 2;
    ort.env.wasm.numThreads = scope.crossOriginIsolated ? Math.min(4, hardwareConcurrency) : 1;
    ort.env.wasm.proxy = false;
    const runtimeOrigin = scope.location?.origin || scope.origin;
    const runtimeBase = assetBaseUrl || (runtimeOrigin && runtimeOrigin !== "null" ? `${runtimeOrigin}/` : "");
    if (!runtimeBase) throw new Error("無法確認 AI 執行來源，請重新整理後再試。");
    ort.env.wasm.wasmPaths = {
      wasm: new URL("wasm/ort-wasm-simd-threaded.asyncify.wasm", runtimeBase).href,
    };

    const hasWebGpu = Boolean((scope.navigator as Navigator & { gpu?: unknown }).gpu);
    if (backendPreference === "webgpu" && !hasWebGpu) throw new Error("此裝置未提供 WebGPU。");
    const supportsWebGpu = backendPreference !== "wasm" && hasWebGpu;
    const backend = supportsWebGpu ? "WebGPU" : "WASM";
    const nextProcessor = new DemucsProcessor({
      ort,
      sessionOptions: {
        executionProviders: supportsWebGpu ? ["webgpu", "wasm"] : ["wasm"],
        graphOptimizationLevel: "basic",
        enableCpuMemArena: false,
        enableMemPattern: false,
      },
      onProgress: ({ progress, currentSegment, totalSegments }) => {
        scope.postMessage({ type: "separation-progress", requestId: activeRequestId, progress, currentSegment, totalSegments });
      },
    });
    const model = await loadModel();
    scope.postMessage({ type: "engine-progress", backend });
    await nextProcessor.loadModel(model);
    processor = nextProcessor;
    scope.postMessage({ type: "ready", backend });
  })();
  try {
    await initializing;
  } finally {
    initializing = null;
  }
}

async function loadModel(): Promise<ArrayBuffer> {
  const cache = scope.caches ? await scope.caches.open(LOCAL_MODEL_CACHE) : null;
  const cached = cache ? await cache.match(LOCAL_MODEL_URL) : null;
  if (cached) return readResponse(cached, true);

  const response = await fetch(LOCAL_MODEL_URL, { mode: "cors", credentials: "omit", referrerPolicy: "no-referrer" });
  if (!response.ok) throw new Error(`AI 模型下載失敗（${response.status}）`);
  // Persist the model in the background. Waiting for a 180 MB CacheStorage
  // write made the UI sit at 100% while no inference session existed yet.
  if (cache) void cache.put(LOCAL_MODEL_URL, response.clone()).catch(() => undefined);
  const model = await readResponse(response, false);
  return model;
}

async function readResponse(response: Response, cached: boolean): Promise<ArrayBuffer> {
  const total = Number(response.headers.get("content-length")) || 0;
  if (!response.body) {
    const buffer = await response.arrayBuffer();
    scope.postMessage({ type: "model-progress", loaded: buffer.byteLength, total: buffer.byteLength, cached });
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    scope.postMessage({ type: "model-progress", loaded, total, cached });
  }
  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined.buffer;
}

async function separate(request: Extract<LocalSeparatorRequest, { type: "separate" }>): Promise<void> {
  await initialize();
  if (!processor) throw new Error("本機 AI 尚未完成載入。");
  activeRequestId = request.requestId;
  const result = await processor.separate(new Float32Array(request.left), new Float32Array(request.right));

  if (request.mode === "instrumental") {
    const instrumental = mixInstrumental(result);
    const left = toArrayBuffer(instrumental.left);
    const right = toArrayBuffer(instrumental.right);
    scope.postMessage(
      { type: "instrumental-result", requestId: request.requestId, left, right },
      [left, right],
    );
    return;
  }

  scope.postMessage({ type: "encoding", requestId: request.requestId });
  const files = createFiles(result, request.mode);
  scope.postMessage(
    { type: "file-result", requestId: request.requestId, files },
    files.map((file) => file.wav),
  );
}

function createFiles(result: SeparationResult, mode: "two_stem" | "four_stem") {
  if (mode === "two_stem") {
    return [
      { stem: "vocals" as const, wav: encodeStereoWav(result.vocals, CONSTANTS.SAMPLE_RATE) },
      { stem: "instrumental" as const, wav: encodeStereoWav(mixInstrumental(result), CONSTANTS.SAMPLE_RATE) },
    ];
  }
  return [
    { stem: "vocals" as const, wav: encodeStereoWav(result.vocals, CONSTANTS.SAMPLE_RATE) },
    { stem: "drums" as const, wav: encodeStereoWav(result.drums, CONSTANTS.SAMPLE_RATE) },
    { stem: "bass" as const, wav: encodeStereoWav(result.bass, CONSTANTS.SAMPLE_RATE) },
    { stem: "other" as const, wav: encodeStereoWav(result.other, CONSTANTS.SAMPLE_RATE) },
  ];
}

function postError(error: unknown, requestId?: string): void {
  const raw = error instanceof Error ? error.message : "本機 AI 執行失敗。";
  const message = /out of memory|memory|allocation/i.test(raw)
    ? "裝置記憶體不足，請關閉其他分頁後重試或使用較短的歌曲。"
    : raw;
  scope.postMessage({ type: "error", requestId, message });
}

function toArrayBuffer(view: Float32Array): ArrayBuffer {
  if (view.buffer instanceof ArrayBuffer && view.byteOffset === 0 && view.byteLength === view.buffer.byteLength) return view.buffer;
  return view.slice().buffer as ArrayBuffer;
}
