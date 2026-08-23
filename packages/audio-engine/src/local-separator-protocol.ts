export type LocalSeparationMode = "two_stem" | "four_stem";

export const LOCAL_MODEL_URL = "https://huggingface.co/timcsy/demucs-web-onnx/resolve/main/htdemucs_embedded.onnx";
export const LOCAL_MODEL_CACHE = "ai-karaoke-model-v1";

export type LocalSeparatorRequest =
  | { type: "initialize"; backendPreference?: "auto" | "webgpu" | "wasm"; assetBaseUrl?: string }
  | {
      type: "separate";
      requestId: string;
      mode: LocalSeparationMode | "instrumental";
      left: ArrayBuffer;
      right: ArrayBuffer;
    };

export type LocalSeparatorResponse =
  | { type: "booted" }
  | { type: "model-progress"; loaded: number; total: number; cached: boolean }
  | { type: "engine-progress"; backend: "WebGPU" | "WASM" }
  | { type: "ready"; backend: "WebGPU" | "WASM" }
  | { type: "separation-progress"; requestId: string; progress: number; currentSegment: number; totalSegments: number }
  | { type: "encoding"; requestId: string }
  | { type: "instrumental-result"; requestId: string; left: ArrayBuffer; right: ArrayBuffer }
  | { type: "file-result"; requestId: string; files: Array<{ stem: "vocals" | "instrumental" | "drums" | "bass" | "other"; wav: ArrayBuffer }> }
  | { type: "error"; requestId?: string; message: string };
