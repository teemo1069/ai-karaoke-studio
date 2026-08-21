import assert from "node:assert/strict";
import test from "node:test";
import { displayAudioOptions } from "../packages/audio-engine/src/source-capture.ts";

test("tab capture requests audio and suppresses only the browser's duplicate playback", () => {
  const options = displayAudioOptions();
  assert.equal(options.video, true);
  assert.equal(options.audio.suppressLocalAudioPlayback, true);
  assert.equal(options.audio.echoCancellation, false);
  assert.equal(options.audio.noiseSuppression, false);
});
