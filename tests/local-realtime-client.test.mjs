import assert from "node:assert/strict";
import test from "node:test";
import {
  LIVE_AI_ENGINE_TIMEOUT_MS,
  LIVE_AI_INFERENCE_TIMEOUT_MS,
  LIVE_AI_MODEL_STALL_TIMEOUT_MS,
  LocalRealtimeAiClient,
  supportsWebGpu,
} from "../packages/audio-engine/src/local-realtime-client.ts";

test("live AI timeout limits are finite and suitable for realtime use", () => {
  assert.equal(LIVE_AI_MODEL_STALL_TIMEOUT_MS, 45_000);
  assert.equal(LIVE_AI_ENGINE_TIMEOUT_MS, 120_000);
  assert.equal(LIVE_AI_INFERENCE_TIMEOUT_MS, 30_000);
  assert.equal(supportsWebGpu({}), false);
  assert.equal(supportsWebGpu({ gpu: {} }), true);
});

test("live mode never starts the slow WASM engine when WebGPU is unavailable", async (context) => {
  const mocks = installBrowserAudioMocks(context, { webGpu: false });
  const statuses = [];
  let fallbacks = 0;
  const client = new LocalRealtimeAiClient({
    pitchShiftFactory: mocks.pitchShiftFactory,
    onStatus: (status, detail) => statuses.push({ status, detail }),
    onFallback: () => { fallbacks += 1; },
  });

  await client.start(mocks.musicStream, null);

  assert.equal(mocks.workers.length, 0);
  assert.equal(fallbacks, 1);
  assert.deepEqual(statuses.at(-1), {
    status: "buffering",
    detail: "目前僅用中央聲道抑制・AI 分離需要 WebGPU",
  });
  await client.stop();
});

test("a stalled WebGPU engine falls back instead of waiting indefinitely", async (context) => {
  const mocks = installBrowserAudioMocks(context, { webGpu: true });
  const statuses = [];
  let fallbacks = 0;
  const client = new LocalRealtimeAiClient({
    pitchShiftFactory: mocks.pitchShiftFactory,
    modelStallTimeoutMs: 100,
    engineTimeoutMs: 5,
    onStatus: (status, detail) => statuses.push({ status, detail }),
    onFallback: () => { fallbacks += 1; },
  });

  await client.start(mocks.musicStream, null);
  const worker = mocks.workers[0];
  assert.deepEqual(worker.posts[0], {
    type: "initialize",
    backendPreference: "webgpu",
    assetBaseUrl: "https://example.test/app/",
  });
  worker.emit({ type: "engine-progress", backend: "WebGPU" });
  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.equal(worker.terminated, true);
  assert.equal(fallbacks, 1);
  assert.deepEqual(statuses.at(-1), {
    status: "buffering",
    detail: "AI 引擎建立逾時・目前僅用中央聲道抑制",
  });
  await client.stop();
});

test("slow inference also returns to immediate vocal reduction", async (context) => {
  const mocks = installBrowserAudioMocks(context, { webGpu: true });
  const statuses = [];
  let fallbacks = 0;
  const client = new LocalRealtimeAiClient({
    pitchShiftFactory: mocks.pitchShiftFactory,
    modelStallTimeoutMs: 100,
    inferenceTimeoutMs: 5,
    onStatus: (status, detail) => statuses.push({ status, detail }),
    onFallback: () => { fallbacks += 1; },
  });

  await client.start(mocks.musicStream, null);
  const worker = mocks.workers[0];
  worker.emit({ type: "ready", backend: "WebGPU" });
  client.pending = [{ left: new Float32Array(32), right: new Float32Array(32) }];
  client.processNext();
  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.equal(worker.posts.some((message) => message.type === "separate"), true);
  assert.equal(worker.terminated, true);
  assert.equal(fallbacks, 1);
  assert.deepEqual(statuses.at(-1), {
    status: "buffering",
    detail: "AI 分離速度不足・目前僅用中央聲道抑制",
  });
  await client.stop();
});

test("key shifting affects accompaniment while microphone bypasses the pitch stage", async (context) => {
  const mocks = installBrowserAudioMocks(context, { webGpu: false });
  const microphoneStream = { getAudioTracks: () => [{ kind: "audio" }] };
  const client = new LocalRealtimeAiClient({
    keyShift: 2,
    pitchShiftFactory: mocks.pitchShiftFactory,
  });

  await client.start(mocks.musicStream, microphoneStream);

  const stage = mocks.pitchStages[0];
  assert.equal(stage.initialSemitones, 2);
  client.setKeyShift(99);
  assert.deepEqual(stage.semitoneChanges, [6]);

  const microphoneSource = mocks.sourceNodes.find((node) => node.stream === microphoneStream);
  const microphoneGain = microphoneSource.connections[0];
  assert.equal(microphoneGain.connections.includes(mocks.destination), true);
  assert.equal(microphoneGain.connections.includes(stage.input), false);
  assert.equal(stage.input.incoming.length, 1, "only AI accompaniment enters the pitch stage");

  await client.stop();
  assert.equal(stage.disconnected, true);
});

function installBrowserAudioMocks(context, { webGpu }) {
  const descriptors = new Map([
    ["navigator", Object.getOwnPropertyDescriptor(globalThis, "navigator")],
    ["AudioContext", Object.getOwnPropertyDescriptor(globalThis, "AudioContext")],
    ["AudioWorkletNode", Object.getOwnPropertyDescriptor(globalThis, "AudioWorkletNode")],
    ["Worker", Object.getOwnPropertyDescriptor(globalThis, "Worker")],
    ["document", Object.getOwnPropertyDescriptor(globalThis, "document")],
  ]);
  const originalFetch = globalThis.fetch;
  const originalCreateObjectUrl = URL.createObjectURL;
  const originalRevokeObjectUrl = URL.revokeObjectURL;
  const workers = [];
  const sourceNodes = [];
  const pitchStages = [];

  class AudioNodeMock {
    connections = [];
    incoming = [];
    connect(destination) {
      this.connections.push(destination);
      destination.incoming?.push(this);
      return destination;
    }
    disconnect() {}
  }
  class GainNodeMock extends AudioNodeMock {
    gain = { value: 1 };
  }
  const destination = new AudioNodeMock();
  class AudioContextMock {
    state = "running";
    sampleRate = 44_100;
    currentTime = 0;
    destination = destination;
    audioWorklet = { addModule: async () => {} };
    createGain() { return new GainNodeMock(); }
    createMediaStreamSource(stream) {
      const node = new AudioNodeMock();
      node.stream = stream;
      sourceNodes.push(node);
      return node;
    }
    async resume() {}
    async close() { this.state = "closed"; }
  }
  class AudioWorkletNodeMock extends AudioNodeMock {
    port = { onmessage: null, close() {} };
  }
  class WorkerMock {
    posts = [];
    listeners = { message: [], error: [] };
    terminated = false;
    constructor() { workers.push(this); }
    addEventListener(type, listener) { this.listeners[type]?.push(listener); }
    postMessage(message) { this.posts.push(message); }
    terminate() { this.terminated = true; }
    emit(data) {
      for (const listener of this.listeners.message.splice(0)) listener({ data });
      this.onmessage?.({ data });
    }
  }

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: webGpu ? { gpu: {} } : {},
  });
  Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: AudioContextMock });
  Object.defineProperty(globalThis, "AudioWorkletNode", { configurable: true, value: AudioWorkletNodeMock });
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: WorkerMock });
  Object.defineProperty(globalThis, "document", {
    configurable: true,
    value: { baseURI: "https://example.test/app/" },
  });
  globalThis.fetch = async (url) => new Response(
    String(url).includes("/workers/") ? "x".repeat(100_001) : "registerProcessor('pcm-capture-processor', class {});",
    { status: 200 },
  );
  URL.createObjectURL = () => "blob:https://example.test/local-ai";
  URL.revokeObjectURL = () => {};

  const pitchShiftFactory = async (_audioContext, initialSemitones) => {
    const stage = {
      input: new AudioNodeMock(),
      output: new AudioNodeMock(),
      initialSemitones,
      semitoneChanges: [],
      disconnected: false,
      setSemitones(value) { this.semitoneChanges.push(value); },
      disconnect() { this.disconnected = true; },
    };
    pitchStages.push(stage);
    return stage;
  };

  context.after(() => {
    for (const [name, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
    globalThis.fetch = originalFetch;
    URL.createObjectURL = originalCreateObjectUrl;
    URL.revokeObjectURL = originalRevokeObjectUrl;
  });

  return {
    musicStream: { getAudioTracks: () => [{ kind: "audio" }] },
    workers,
    destination,
    pitchShiftFactory,
    pitchStages,
    sourceNodes,
  };
}
