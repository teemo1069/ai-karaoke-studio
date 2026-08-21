export const LOCAL_AI_SAMPLE_RATE = 44_100;
// HTDemucs uses a 7.8 second training window. A 75% stride gives the live
// path one inference per chunk while the model pads the remaining context.
export const LOCAL_AI_SEGMENT_SAMPLES = 257_985;
export const LOCAL_AI_SEGMENT_SECONDS = LOCAL_AI_SEGMENT_SAMPLES / LOCAL_AI_SAMPLE_RATE;

export type StereoSamples = {
  left: Float32Array;
  right: Float32Array;
};

export type FourStemSamples = {
  drums: StereoSamples;
  bass: StereoSamples;
  other: StereoSamples;
  vocals: StereoSamples;
};

export function mixInstrumental(stems: Pick<FourStemSamples, "drums" | "bass" | "other">): StereoSamples {
  const length = stems.drums.left.length;
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    left[index] = stems.drums.left[index] + stems.bass.left[index] + stems.other.left[index];
    right[index] = stems.drums.right[index] + stems.bass.right[index] + stems.other.right[index];
  }
  return { left, right };
}

export function encodeStereoWav(stem: StereoSamples, sampleRate = LOCAL_AI_SAMPLE_RATE): ArrayBuffer {
  const frameCount = Math.min(stem.left.length, stem.right.length);
  const bytesPerSample = 2;
  const channelCount = 2;
  const dataBytes = frameCount * channelCount * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channelCount * bytesPerSample, true);
  view.setUint16(32, channelCount * bytesPerSample, true);
  view.setUint16(34, bytesPerSample * 8, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  let offset = 44;
  for (let index = 0; index < frameCount; index += 1) {
    view.setInt16(offset, floatToPcm16(stem.left[index]), true);
    view.setInt16(offset + 2, floatToPcm16(stem.right[index]), true);
    offset += 4;
  }
  return buffer;
}

export function safeDownloadName(filename: string): string {
  const withoutExtension = filename.replace(/\.[^.]+$/, "");
  const cleaned = withoutExtension.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "-").trim();
  return cleaned.slice(0, 90) || "ai-karaoke";
}

function floatToPcm16(value: number): number {
  const sample = Math.max(-1, Math.min(1, Number.isFinite(value) ? value : 0));
  return sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
}

function writeAscii(view: DataView, offset: number, value: string): void {
  for (let index = 0; index < value.length; index += 1) view.setUint8(offset + index, value.charCodeAt(index));
}
