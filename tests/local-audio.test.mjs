import assert from "node:assert/strict";
import test from "node:test";
import {
  encodeStereoWav,
  LOCAL_AI_SAMPLE_RATE,
  LOCAL_AI_SEGMENT_SAMPLES,
  LOCAL_AI_SEGMENT_SECONDS,
  mixInstrumental,
  safeDownloadName,
} from "../packages/audio-engine/src/local-audio.ts";

test("uses one HTDemucs inference window for live processing", () => {
  assert.equal(LOCAL_AI_SAMPLE_RATE, 44_100);
  assert.equal(LOCAL_AI_SEGMENT_SAMPLES, 257_985);
  assert.ok(LOCAL_AI_SEGMENT_SECONDS > 5.8 && LOCAL_AI_SEGMENT_SECONDS < 5.9);
});

test("mixes drums, bass and other into the instrumental stem", () => {
  const result = mixInstrumental({
    drums: { left: new Float32Array([0.1, 0.2]), right: new Float32Array([0.2, 0.1]) },
    bass: { left: new Float32Array([0.3, 0.1]), right: new Float32Array([0.1, 0.3]) },
    other: { left: new Float32Array([0.2, 0.3]), right: new Float32Array([0.3, 0.2]) },
  });
  assert.ok(Math.abs(result.left[0] - 0.6) < 1e-6);
  assert.ok(Math.abs(result.right[1] - 0.6) < 1e-6);
});

test("encodes a valid 16-bit stereo WAV header", () => {
  const wav = encodeStereoWav({ left: new Float32Array([0, 1]), right: new Float32Array([0, -1]) }, 44_100);
  const view = new DataView(wav);
  const ascii = (offset, length) => String.fromCharCode(...new Uint8Array(wav, offset, length));
  assert.equal(ascii(0, 4), "RIFF");
  assert.equal(ascii(8, 4), "WAVE");
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 44_100);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(view.getUint32(40, true), 8);
  assert.equal(wav.byteLength, 52);
});

test("sanitizes output filenames", () => {
  assert.equal(safeDownloadName("我的:歌曲?.mp3"), "我的-歌曲-");
  assert.equal(safeDownloadName(".wav"), "ai-karaoke");
});
