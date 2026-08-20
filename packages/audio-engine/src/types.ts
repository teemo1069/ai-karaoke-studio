export type KaraokeMixSettings = {
  microphoneGain: number;
  accompanimentGain: number;
  masterGain: number;
  lowGainDb: number;
  midGainDb: number;
  highGainDb: number;
  compressorEnabled: boolean;
  monitorMicrophone: boolean;
};

export const DEFAULT_MIX_SETTINGS: KaraokeMixSettings = {
  microphoneGain: 1,
  accompanimentGain: 0.82,
  masterGain: 0.9,
  lowGainDb: 0,
  midGainDb: 0,
  highGainDb: 0,
  compressorEnabled: true,
  monitorMicrophone: true,
};

export type RecordingManifest = {
  version: 1;
  sampleRate: number;
  startedAt: string;
  durationMs: number;
  microphoneDeviceId: string | null;
  accompanimentAssetId: string;
  syncOffsetMs: number;
  settings: KaraokeMixSettings;
};
