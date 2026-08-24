import type { PitchShiftStage } from "./pitch-shift";

export type CapturedSources = { music: MediaStream; microphone: MediaStream | null };

// Keep only a trace of the centre channel while the AI engine is starting.
// Lead vocals are normally mixed in the centre, so this provides an audible
// result immediately instead of replaying the untouched tab audio.
export const CENTER_REDUCTION_MID_GAIN = 0.03;
export const CENTER_REDUCTION_SIDE_GAIN = 1.25;

export function reduceCenteredFrame(left: number, right: number): { left: number; right: number } {
  const mid = (left + right) * 0.5 * CENTER_REDUCTION_MID_GAIN;
  const side = (left - right) * 0.5 * CENTER_REDUCTION_SIDE_GAIN;
  return { left: mid + side, right: mid - side };
}

export function displayAudioOptions(): DisplayMediaStreamOptions {
  return {
    video: true,
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      suppressLocalAudioPlayback: true,
    } as MediaTrackConstraints,
  };
}

export function microphoneAudioOptions(): MediaStreamConstraints {
  return {
    audio: {
      echoCancellation: false,
      noiseSuppression: false,
      autoGainControl: false,
      channelCount: 1,
      sampleRate: { ideal: 44_100 },
    },
  };
}

export async function captureMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("這個瀏覽器無法使用麥克風。");
  }
  return navigator.mediaDevices.getUserMedia(microphoneAudioOptions());
}

export async function captureKaraokeSources(includeMicrophone = false): Promise<CapturedSources> {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error("請使用電腦版 Chrome 或 Edge。");
  }
  const music = await navigator.mediaDevices.getDisplayMedia(displayAudioOptions());
  try {
    const audioTrack = music.getAudioTracks()[0];
    if (!audioTrack) throw new Error("請勾選「分享分頁音訊」。");
    music.getVideoTracks().forEach((track) => track.stop());
    const microphone = includeMicrophone ? await captureMicrophone() : null;
    return { music: new MediaStream([audioTrack]), microphone };
  } catch (error) {
    music.getTracks().forEach((track) => track.stop());
    throw error;
  }
}

export class CapturedTabMonitor {
  private readonly context: AudioContext;
  private readonly source: MediaStreamAudioSourceNode;
  private readonly originalGain: GainNode;
  private readonly reducedGain: GainNode;
  private readonly monitorGain: GainNode;
  private readonly pitchStage: PitchShiftStage;
  private readonly processingNodes: AudioNode[];

  private constructor(
    context: AudioContext,
    source: MediaStreamAudioSourceNode,
    originalGain: GainNode,
    reducedGain: GainNode,
    monitorGain: GainNode,
    pitchStage: PitchShiftStage,
    processingNodes: AudioNode[],
  ) {
    this.context = context;
    this.source = source;
    this.originalGain = originalGain;
    this.reducedGain = reducedGain;
    this.monitorGain = monitorGain;
    this.pitchStage = pitchStage;
    this.processingNodes = processingNodes;
  }

  static async create(stream: MediaStream, initialKeyShift = 0): Promise<CapturedTabMonitor> {
    const context = new AudioContext({ latencyHint: "interactive", sampleRate: 44_100 });
    const source = context.createMediaStreamSource(stream);
    const originalGain = context.createGain();
    const reducedGain = context.createGain();
    const monitorGain = context.createGain();
    const splitter = context.createChannelSplitter(2);
    const merger = context.createChannelMerger(2);
    const midFromLeft = context.createGain();
    const midFromRight = context.createGain();
    const sideFromLeft = context.createGain();
    const sideFromRight = context.createGain();
    const midSum = context.createGain();
    const sideSum = context.createGain();
    const midResidual = context.createGain();
    const midToLeft = context.createGain();
    const midToRight = context.createGain();
    const sideToLeft = context.createGain();
    const sideToRight = context.createGain();

    originalGain.gain.value = 1;
    reducedGain.gain.value = 0;
    monitorGain.gain.value = 1;
    midFromLeft.gain.value = 0.5;
    midFromRight.gain.value = 0.5;
    sideFromLeft.gain.value = 0.5;
    sideFromRight.gain.value = -0.5;
    midResidual.gain.value = CENTER_REDUCTION_MID_GAIN;
    sideToLeft.gain.value = CENTER_REDUCTION_SIDE_GAIN;
    sideToRight.gain.value = -CENTER_REDUCTION_SIDE_GAIN;

    let pitchStage: PitchShiftStage;
    try {
      const { createPitchShiftStage } = await import("./pitch-shift");
      pitchStage = await createPitchShiftStage(context, initialKeyShift);
    } catch (error) {
      await context.close();
      throw error;
    }

    source.connect(originalGain).connect(pitchStage.input);
    source.connect(splitter);
    splitter.connect(midFromLeft, 0);
    splitter.connect(midFromRight, 1);
    splitter.connect(sideFromLeft, 0);
    splitter.connect(sideFromRight, 1);
    midFromLeft.connect(midSum);
    midFromRight.connect(midSum);
    sideFromLeft.connect(sideSum);
    sideFromRight.connect(sideSum);
    midSum.connect(midResidual);
    midResidual.connect(midToLeft).connect(merger, 0, 0);
    midResidual.connect(midToRight).connect(merger, 0, 1);
    sideSum.connect(sideToLeft).connect(merger, 0, 0);
    sideSum.connect(sideToRight).connect(merger, 0, 1);
    merger.connect(reducedGain).connect(pitchStage.input);
    pitchStage.output.connect(monitorGain);
    monitorGain.connect(context.destination);
    await context.resume();
    return new CapturedTabMonitor(
      context,
      source,
      originalGain,
      reducedGain,
      monitorGain,
      pitchStage,
      [splitter, merger, midFromLeft, midFromRight, sideFromLeft, sideFromRight, midSum, sideSum, midResidual, midToLeft, midToRight, sideToLeft, sideToRight],
    );
  }

  setVocalReduction(enabled: boolean): void {
    const now = this.context.currentTime;
    this.originalGain.gain.cancelScheduledValues(now);
    this.reducedGain.gain.cancelScheduledValues(now);
    this.originalGain.gain.setTargetAtTime(enabled ? 0 : 1, now, 0.025);
    this.reducedGain.gain.setTargetAtTime(enabled ? 1 : 0, now, 0.025);
  }

  setOriginalVolume(volume: number): void {
    const now = this.context.currentTime;
    this.monitorGain.gain.cancelScheduledValues(now);
    this.monitorGain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), now, 0.04);
  }

  setKeyShift(semitones: number): void {
    this.pitchStage.setSemitones(semitones);
  }

  async close(): Promise<void> {
    this.source.disconnect();
    this.originalGain.disconnect();
    this.reducedGain.disconnect();
    this.monitorGain.disconnect();
    this.pitchStage.disconnect();
    this.processingNodes.forEach((node) => node.disconnect());
    if (this.context.state !== "closed") await this.context.close();
  }
}
