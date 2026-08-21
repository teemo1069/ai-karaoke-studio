export type CapturedSources = { music: MediaStream; microphone: MediaStream | null };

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
  private readonly gain: GainNode;

  private constructor(context: AudioContext, source: MediaStreamAudioSourceNode, gain: GainNode) {
    this.context = context;
    this.source = source;
    this.gain = gain;
  }

  static async create(stream: MediaStream): Promise<CapturedTabMonitor> {
    const context = new AudioContext({ latencyHint: "interactive", sampleRate: 44_100 });
    const source = context.createMediaStreamSource(stream);
    const gain = context.createGain();
    gain.gain.value = 1;
    source.connect(gain).connect(context.destination);
    await context.resume();
    return new CapturedTabMonitor(context, source, gain);
  }

  setOriginalVolume(volume: number): void {
    const now = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), now, 0.04);
  }

  async close(): Promise<void> {
    this.source.disconnect();
    this.gain.disconnect();
    if (this.context.state !== "closed") await this.context.close();
  }
}
