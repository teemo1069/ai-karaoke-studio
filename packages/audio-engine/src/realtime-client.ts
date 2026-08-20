export type RealtimeClientStatus = "connecting" | "buffering" | "running" | "stopped" | "error";

export type RealtimeClientOptions = {
  gatewayUrl: string;
  sessionId: string;
  authToken: string;
  modelId?: string;
  microphoneGain?: number;
  onStatus?: (status: RealtimeClientStatus, detail?: string) => void;
  onLatency?: (milliseconds: number) => void;
};

export class RealtimeAiClient {
  private readonly options: RealtimeClientOptions;
  private context: AudioContext | null = null;
  private socket: WebSocket | null = null;
  private captureNode: AudioWorkletNode | null = null;
  private musicSource: MediaStreamAudioSourceNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micGain: GainNode | null = null;
  private master: GainNode | null = null;
  private silent: GainNode | null = null;
  private nextPlaybackTime = 0;

  constructor(options: RealtimeClientOptions) {
    this.options = options;
  }

  async start(musicStream: MediaStream, microphoneStream: MediaStream): Promise<void> {
    if (this.socket || this.context) throw new Error("Realtime AI session is already active");
    this.options.onStatus?.("connecting");
    const context = new AudioContext({ latencyHint: "interactive", sampleRate: 48_000 });
    this.context = context;
    await context.audioWorklet.addModule("/worklets/pcm-capture-processor.js");
    await context.resume();

    this.master = context.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(context.destination);
    this.micGain = context.createGain();
    this.micGain.gain.value = this.options.microphoneGain ?? 1;
    this.micSource = context.createMediaStreamSource(microphoneStream);
    this.micSource.connect(this.micGain).connect(this.master);

    this.musicSource = context.createMediaStreamSource(musicStream);
    this.captureNode = new AudioWorkletNode(context, "pcm-capture-processor", {
      numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2],
    });
    this.silent = context.createGain();
    this.silent.gain.value = 0;
    this.musicSource.connect(this.captureNode).connect(this.silent).connect(context.destination);

    const socketUrl = new URL(this.options.gatewayUrl);
    socketUrl.pathname = `${socketUrl.pathname.replace(/\/$/, "")}/v1/realtime/${encodeURIComponent(this.options.sessionId)}`;
    const socket = new WebSocket(socketUrl);
    socket.binaryType = "arraybuffer";
    this.socket = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: "start", sampleRate: context.sampleRate, channels: 2, format: "f32le", modelId: this.options.modelId ?? "realtime-default", token: this.options.authToken }));
      this.options.onStatus?.("buffering", "AI 正在累積第一段音訊");
    };
    socket.onmessage = (event) => this.handleMessage(event.data);
    socket.onerror = () => this.options.onStatus?.("error", "AI 串流連線發生錯誤");
    socket.onclose = () => this.options.onStatus?.("stopped");
    this.captureNode.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(event.data);
    };

    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error("AI 串流服務連線逾時")), 10_000);
      socket.addEventListener("open", () => { window.clearTimeout(timeout); resolve(); }, { once: true });
      socket.addEventListener("error", () => { window.clearTimeout(timeout); reject(new Error("無法連線即時 AI GPU")); }, { once: true });
    });
  }

  private handleMessage(data: string | ArrayBuffer): void {
    if (typeof data === "string") {
      const message = JSON.parse(data) as { type?: string; detail?: string; latencyMs?: number };
      if (message.type === "ready") this.options.onStatus?.("buffering", message.detail);
      if (message.type === "processing") this.options.onStatus?.("running", message.detail);
      if (message.type === "error") this.options.onStatus?.("error", message.detail);
      if (message.latencyMs) this.options.onLatency?.(message.latencyMs);
      return;
    }
    if (!this.context || !this.master) return;
    const interleaved = new Float32Array(data);
    const frames = Math.floor(interleaved.length / 2);
    const buffer = this.context.createBuffer(2, frames, this.context.sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(1);
    for (let frame = 0; frame < frames; frame += 1) {
      left[frame] = interleaved[frame * 2];
      right[frame] = interleaved[frame * 2 + 1];
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    const earliest = this.context.currentTime + 0.06;
    this.nextPlaybackTime = Math.max(this.nextPlaybackTime, earliest);
    source.start(this.nextPlaybackTime);
    this.nextPlaybackTime += buffer.duration;
    this.options.onStatus?.("running", "AI 伴奏串流中");
  }

  async stop(): Promise<void> {
    this.captureNode?.port.close();
    this.captureNode?.disconnect();
    this.musicSource?.disconnect();
    this.micSource?.disconnect();
    this.socket?.close(1000, "client stop");
    this.socket = null;
    if (this.context && this.context.state !== "closed") await this.context.close();
    this.context = null;
    this.options.onStatus?.("stopped");
  }
}
