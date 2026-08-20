import { DEFAULT_MIX_SETTINGS, type KaraokeMixSettings } from "./types";

export class KaraokeAudioEngine {
  readonly context: AudioContext;
  readonly recordingDestination: MediaStreamAudioDestinationNode;
  private readonly micGain: GainNode;
  private readonly accompanimentGain: GainNode;
  private readonly low: BiquadFilterNode;
  private readonly mid: BiquadFilterNode;
  private readonly high: BiquadFilterNode;
  private readonly compressor: DynamicsCompressorNode;
  private readonly recordingMaster: GainNode;
  private readonly monitorMaster: GainNode;
  private readonly micMonitorGain: GainNode;
  private musicSource: MediaElementAudioSourceNode | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micStream: MediaStream | null = null;
  private settings: KaraokeMixSettings = { ...DEFAULT_MIX_SETTINGS };

  constructor(context = new AudioContext({ latencyHint: "interactive", sampleRate: 48_000 })) {
    this.context = context;
    this.recordingDestination = context.createMediaStreamDestination();
    this.micGain = context.createGain();
    this.accompanimentGain = context.createGain();
    this.low = context.createBiquadFilter();
    this.mid = context.createBiquadFilter();
    this.high = context.createBiquadFilter();
    this.compressor = context.createDynamicsCompressor();
    this.recordingMaster = context.createGain();
    this.monitorMaster = context.createGain();
    this.micMonitorGain = context.createGain();

    this.low.type = "lowshelf"; this.low.frequency.value = 180;
    this.mid.type = "peaking"; this.mid.frequency.value = 1_500; this.mid.Q.value = 0.8;
    this.high.type = "highshelf"; this.high.frequency.value = 5_500;
    this.compressor.threshold.value = -18;
    this.compressor.knee.value = 12;
    this.compressor.ratio.value = 3;
    this.compressor.attack.value = 0.008;
    this.compressor.release.value = 0.18;

    this.micGain.connect(this.low).connect(this.mid).connect(this.high).connect(this.compressor);
    this.compressor.connect(this.recordingMaster);
    this.compressor.connect(this.micMonitorGain).connect(this.monitorMaster);
    this.accompanimentGain.connect(this.recordingMaster);
    this.accompanimentGain.connect(this.monitorMaster);
    this.recordingMaster.connect(this.recordingDestination);
    this.monitorMaster.connect(context.destination);
    this.applySettings(this.settings);
  }

  async resume(): Promise<void> {
    if (this.context.state === "suspended") await this.context.resume();
  }

  attachAccompaniment(element: HTMLMediaElement): void {
    if (this.musicSource) throw new Error("An accompaniment element is already attached");
    this.musicSource = this.context.createMediaElementSource(element);
    this.musicSource.connect(this.accompanimentGain);
  }

  attachMicrophone(stream: MediaStream): void {
    this.detachMicrophone();
    this.micStream = stream;
    this.micSource = this.context.createMediaStreamSource(stream);
    this.micSource.connect(this.micGain);
  }

  async requestMicrophone(deviceId?: string): Promise<MediaStream> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
        sampleRate: { ideal: 48_000 },
      },
    });
    this.attachMicrophone(stream);
    return stream;
  }

  applySettings(next: Partial<KaraokeMixSettings>): KaraokeMixSettings {
    this.settings = { ...this.settings, ...next };
    const now = this.context.currentTime;
    this.micGain.gain.setTargetAtTime(this.settings.microphoneGain, now, 0.01);
    this.accompanimentGain.gain.setTargetAtTime(this.settings.accompanimentGain, now, 0.01);
    this.recordingMaster.gain.setTargetAtTime(this.settings.masterGain, now, 0.01);
    this.monitorMaster.gain.setTargetAtTime(this.settings.masterGain, now, 0.01);
    this.micMonitorGain.gain.setTargetAtTime(this.settings.monitorMicrophone ? 1 : 0, now, 0.01);
    this.low.gain.setTargetAtTime(this.settings.lowGainDb, now, 0.01);
    this.mid.gain.setTargetAtTime(this.settings.midGainDb, now, 0.01);
    this.high.gain.setTargetAtTime(this.settings.highGainDb, now, 0.01);
    this.compressor.ratio.setTargetAtTime(this.settings.compressorEnabled ? 3 : 1, now, 0.01);
    return { ...this.settings };
  }

  getSettings(): KaraokeMixSettings {
    return { ...this.settings };
  }

  getRecordingStream(): MediaStream {
    return this.recordingDestination.stream;
  }

  detachMicrophone(): void {
    this.micSource?.disconnect();
    this.micSource = null;
    this.micStream?.getTracks().forEach((track) => track.stop());
    this.micStream = null;
  }

  async close(): Promise<void> {
    this.detachMicrophone();
    this.musicSource?.disconnect();
    this.musicSource = null;
    await this.context.close();
  }
}
