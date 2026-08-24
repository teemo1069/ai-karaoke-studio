import { LOCAL_AI_SEGMENT_SAMPLES } from "./local-audio";
import { browserAssetBaseUrl, browserAssetUrl } from "./browser-assets";
import { clampKeyShift } from "./key-shift";
import type { LocalSeparatorRequest, LocalSeparatorResponse } from "./local-separator-protocol";
import { createLocalSeparatorWorker, terminateLocalSeparatorWorker } from "./local-separator-worker-loader";
import type { PitchShiftStage } from "./pitch-shift";
import type { RealtimeClientStatus } from "./realtime-client";

export type PitchShiftFactory = (context: AudioContext, initialSemitones: number) => Promise<PitchShiftStage>;

export type LocalRealtimeClientOptions = {
  microphoneGain?: number;
  keyShift?: number;
  pitchShiftFactory?: PitchShiftFactory;
  modelStallTimeoutMs?: number;
  engineTimeoutMs?: number;
  inferenceTimeoutMs?: number;
  onStatus?: (status: RealtimeClientStatus, detail?: string) => void;
  onModelProgress?: (progress: number) => void;
  onPlaybackStart?: () => void;
  onFallback?: () => void;
};

export const LIVE_AI_MODEL_STALL_TIMEOUT_MS = 45_000;
export const LIVE_AI_ENGINE_TIMEOUT_MS = 120_000;
export const LIVE_AI_INFERENCE_TIMEOUT_MS = 30_000;

export class LocalRealtimeAiClient {
  private readonly options: LocalRealtimeClientOptions;
  private context: AudioContext | null = null;
  private worker: Worker | null = null;
  private captureNode: AudioWorkletNode | null = null;
  private musicSource: MediaStreamAudioSourceNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGain: GainNode | null = null;
  private outputGain: GainNode | null = null;
  private pitchStage: PitchShiftStage | null = null;
  private silent: GainNode | null = null;
  private left = new Float32Array(LOCAL_AI_SEGMENT_SAMPLES);
  private right = new Float32Array(LOCAL_AI_SEGMENT_SAMPLES);
  private frames = 0;
  private modelReady = false;
  private processing = false;
  private pending: { left: Float32Array; right: Float32Array }[] = [];
  private nextPlaybackTime = 0;
  private firstPlayback = true;
  private stopped = false;
  private startupTimer: ReturnType<typeof setTimeout> | null = null;
  private inferenceTimer: ReturnType<typeof setTimeout> | null = null;
  private realtimeOnly = false;
  private keyShift: number;

  constructor(options: LocalRealtimeClientOptions = {}) {
    this.options = options;
    this.keyShift = clampKeyShift(options.keyShift ?? 0);
  }

  async start(musicStream: MediaStream, microphoneStream: MediaStream | null): Promise<void> {
    if (this.context || this.worker) throw new Error("本機 AI 已經啟動。");
    this.stopped = false;
    this.realtimeOnly = false;
    this.options.onStatus?.("connecting", "載入本機 AI 模型");
    const context = new AudioContext({ latencyHint: "interactive", sampleRate: 44_100 });
    this.context = context;
    await addInlineAudioWorklet(context, browserAssetUrl("worklets/pcm-capture-processor.js"));
    await context.resume();

    const pitchShiftFactory = this.options.pitchShiftFactory ?? createDefaultPitchShiftStage;
    this.pitchStage = await pitchShiftFactory(context, this.keyShift);
    this.outputGain = context.createGain();
    this.outputGain.gain.value = 0.92;
    this.outputGain.connect(this.pitchStage.input);
    this.pitchStage.output.connect(context.destination);
    if (microphoneStream?.getAudioTracks().length) {
      this.micGain = context.createGain();
      this.micGain.gain.value = this.options.microphoneGain ?? 0.85;
      this.micSource = context.createMediaStreamSource(microphoneStream);
      this.micSource.connect(this.micGain).connect(context.destination);
    }

    this.musicSource = context.createMediaStreamSource(musicStream);
    this.captureNode = new AudioWorkletNode(context, "pcm-capture-processor", {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    });
    this.silent = context.createGain();
    this.silent.gain.value = 0;
    this.musicSource.connect(this.captureNode).connect(this.silent).connect(context.destination);
    this.captureNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => this.capture(event.data);

    if (!supportsWebGpu()) {
      this.continueRealtimeOnly("目前僅用中央聲道抑制・AI 分離需要 WebGPU");
      return;
    }

    try {
      await this.launchWorker("webgpu");
    } catch (error) {
      const message = error instanceof Error ? error.message : "AI Worker 啟動失敗。";
      this.continueRealtimeOnly(`目前僅用中央聲道抑制・${message}`);
    }
  }

  setKeyShift(semitones: number): void {
    this.keyShift = clampKeyShift(semitones);
    this.pitchStage?.setSemitones(this.keyShift);
  }

  private async launchWorker(backendPreference: "webgpu"): Promise<void> {
    terminateLocalSeparatorWorker(this.worker);
    this.worker = null;
    // Load the same-origin source as a Blob Worker so deployment CDNs cannot
    // break Worker isolation by dropping response-only headers.
    const worker = await createLocalSeparatorWorker("local-ai-realtime");
    if (this.stopped) {
      terminateLocalSeparatorWorker(worker);
      return;
    }
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<LocalSeparatorResponse>) => {
      if (this.worker === worker) this.handleWorkerMessage(event.data);
    };
    worker.onerror = (event) => {
      if (this.worker === worker) {
        this.handleWorkerFailure(event.message?.trim() ? `本機 AI 啟動失敗：${event.message}` : "本機 AI Worker 啟動失敗。");
      }
    };
    worker.onmessageerror = () => {
      if (this.worker === worker) this.handleWorkerFailure("本機 AI 通訊失敗，請重新整理後再試。");
    };
    const request: LocalSeparatorRequest = {
      type: "initialize",
      backendPreference,
      assetBaseUrl: browserAssetBaseUrl(),
    };
    worker.postMessage(request);
    this.armStartupTimeout(
      this.options.modelStallTimeoutMs ?? LIVE_AI_MODEL_STALL_TIMEOUT_MS,
      "AI 模型載入逾時・目前僅用中央聲道抑制",
    );
  }

  private capture(buffer: ArrayBuffer): void {
    if (this.stopped || this.realtimeOnly) return;
    const interleaved = new Float32Array(buffer);
    const incomingFrames = Math.floor(interleaved.length / 2);
    let sourceFrame = 0;
    while (sourceFrame < incomingFrames) {
      const writable = Math.min(incomingFrames - sourceFrame, LOCAL_AI_SEGMENT_SAMPLES - this.frames);
      for (let index = 0; index < writable; index += 1) {
        const sourceIndex = (sourceFrame + index) * 2;
        this.left[this.frames + index] = interleaved[sourceIndex];
        this.right[this.frames + index] = interleaved[sourceIndex + 1];
      }
      this.frames += writable;
      sourceFrame += writable;
      if (this.frames === LOCAL_AI_SEGMENT_SAMPLES) {
        this.pending.push({ left: this.left, right: this.right });
        if (this.pending.length > 2) this.pending.shift();
        this.left = new Float32Array(LOCAL_AI_SEGMENT_SAMPLES);
        this.right = new Float32Array(LOCAL_AI_SEGMENT_SAMPLES);
        this.frames = 0;
        this.processNext();
      }
    }
  }

  private processNext(): void {
    if (!this.worker || !this.modelReady || this.processing || this.pending.length === 0) return;
    const chunk = this.pending.shift();
    if (!chunk) return;
    this.processing = true;
    const requestId = createRequestId();
    const leftBuffer = toArrayBuffer(chunk.left);
    const rightBuffer = toArrayBuffer(chunk.right);
    const request: LocalSeparatorRequest = {
      type: "separate",
      requestId,
      mode: "instrumental",
      left: leftBuffer,
      right: rightBuffer,
    };
    this.worker.postMessage(request, [leftBuffer, rightBuffer]);
    this.clearInferenceTimer();
    this.inferenceTimer = setTimeout(
      () => this.continueRealtimeOnly("AI 分離速度不足・目前僅用中央聲道抑制"),
      this.options.inferenceTimeoutMs ?? LIVE_AI_INFERENCE_TIMEOUT_MS,
    );
  }

  private handleWorkerMessage(message: LocalSeparatorResponse): void {
    if (message.type === "booted") {
      this.options.onStatus?.("connecting", "AI Worker 已啟動・準備模型");
      this.armStartupTimeout(
        this.options.modelStallTimeoutMs ?? LIVE_AI_MODEL_STALL_TIMEOUT_MS,
        "AI 模型載入逾時・目前僅用中央聲道抑制",
      );
      return;
    }
    if (message.type === "model-progress") {
      const progress = message.total > 0 ? message.loaded / message.total : 0;
      this.options.onModelProgress?.(progress);
      this.options.onStatus?.("connecting", `${message.cached ? "讀取" : "下載"} AI 模型 ${Math.round(progress * 100)}%`);
      this.armStartupTimeout(
        this.options.modelStallTimeoutMs ?? LIVE_AI_MODEL_STALL_TIMEOUT_MS,
        "AI 模型載入逾時・目前僅用中央聲道抑制",
      );
      return;
    }
    if (message.type === "engine-progress") {
      this.options.onStatus?.("connecting", `建立 ${message.backend} AI 引擎`);
      this.armStartupTimeout(
        this.options.engineTimeoutMs ?? LIVE_AI_ENGINE_TIMEOUT_MS,
        "AI 引擎建立逾時・目前僅用中央聲道抑制",
      );
      return;
    }
    if (message.type === "ready") {
      this.clearStartupTimer();
      this.modelReady = true;
      this.options.onStatus?.("buffering", `${message.backend}・累積約 6 秒音訊`);
      this.processNext();
      return;
    }
    if (message.type === "separation-progress") {
      this.options.onStatus?.("buffering", `AI 處理 ${Math.round(message.progress * 100)}%`);
      return;
    }
    if (message.type === "instrumental-result") {
      this.clearInferenceTimer();
      this.processing = false;
      this.play(new Float32Array(message.left), new Float32Array(message.right));
      this.processNext();
      return;
    }
    if (message.type === "error") {
      this.handleWorkerFailure(message.message || "本機 AI 執行失敗。");
    }
  }

  private handleWorkerFailure(message: string): void {
    this.continueRealtimeOnly(`目前僅用中央聲道抑制・${message}`);
  }

  private continueRealtimeOnly(message: string): void {
    if (this.stopped || this.realtimeOnly) return;
    this.realtimeOnly = true;
    this.modelReady = false;
    this.processing = false;
    this.pending = [];
    this.clearStartupTimer();
    this.clearInferenceTimer();
    this.captureNode?.port.close();
    this.captureNode?.disconnect();
    this.musicSource?.disconnect();
    this.silent?.disconnect();
    this.captureNode = null;
    this.musicSource = null;
    this.silent = null;
    terminateLocalSeparatorWorker(this.worker);
    this.worker = null;
    this.options.onFallback?.();
    this.options.onStatus?.("buffering", message);
  }

  private play(left: Float32Array, right: Float32Array): void {
    if (!this.context || !this.outputGain || this.stopped) return;
    const length = Math.min(left.length, right.length);
    const buffer = this.context.createBuffer(2, length, this.context.sampleRate);
    buffer.getChannelData(0).set(left.subarray(0, length));
    buffer.getChannelData(1).set(right.subarray(0, length));
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.outputGain);
    const earliest = this.context.currentTime + 0.08;
    this.nextPlaybackTime = Math.max(this.nextPlaybackTime, earliest);
    source.start(this.nextPlaybackTime);
    this.nextPlaybackTime += buffer.duration;
    if (this.firstPlayback) {
      this.firstPlayback = false;
      this.options.onPlaybackStart?.();
    }
    this.options.onStatus?.("running", "本機 AI 伴奏播放中");
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await this.cleanup();
    this.options.onFallback?.();
    this.options.onStatus?.("stopped");
  }

  private async cleanup(): Promise<void> {
    this.clearStartupTimer();
    this.clearInferenceTimer();
    this.captureNode?.port.close();
    this.captureNode?.disconnect();
    this.musicSource?.disconnect();
    this.micSource?.disconnect();
    this.micGain?.disconnect();
    this.outputGain?.disconnect();
    this.pitchStage?.disconnect();
    this.silent?.disconnect();
    terminateLocalSeparatorWorker(this.worker);
    this.worker = null;
    this.pitchStage = null;
    if (this.context && this.context.state !== "closed") await this.context.close();
    this.context = null;
    this.pending = [];
  }

  private armStartupTimeout(milliseconds: number, message: string): void {
    this.clearStartupTimer();
    this.startupTimer = setTimeout(() => this.continueRealtimeOnly(message), milliseconds);
  }

  private clearStartupTimer(): void {
    if (this.startupTimer === null) return;
    clearTimeout(this.startupTimer);
    this.startupTimer = null;
  }

  private clearInferenceTimer(): void {
    if (this.inferenceTimer === null) return;
    clearTimeout(this.inferenceTimer);
    this.inferenceTimer = null;
  }
}

async function createDefaultPitchShiftStage(
  context: AudioContext,
  initialSemitones: number,
): Promise<PitchShiftStage> {
  const { createPitchShiftStage } = await import("./pitch-shift");
  return createPitchShiftStage(context, initialSemitones);
}

export function supportsWebGpu(target: Navigator = navigator): boolean {
  return Boolean((target as Navigator & { gpu?: unknown }).gpu);
}

function createRequestId(): string {
  const bytes = new Uint32Array(2);
  crypto.getRandomValues(bytes);
  return `${bytes[0].toString(16)}${bytes[1].toString(16)}`;
}

function toArrayBuffer(view: Float32Array): ArrayBuffer {
  if (view.buffer instanceof ArrayBuffer && view.byteOffset === 0 && view.byteLength === view.buffer.byteLength) return view.buffer;
  return view.slice().buffer as ArrayBuffer;
}

async function addInlineAudioWorklet(context: AudioContext, sourceUrl: string): Promise<void> {
  const response = await fetch(sourceUrl, { credentials: "same-origin" });
  if (!response.ok) throw new Error(`音訊處理器載入失敗（${response.status}）。`);
  const objectUrl = URL.createObjectURL(new Blob([await response.text()], { type: "application/javascript" }));
  try {
    await context.audioWorklet.addModule(objectUrl);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
