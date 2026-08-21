import assert from "node:assert/strict";
import test from "node:test";
import {
  CENTER_REDUCTION_MID_GAIN,
  CENTER_REDUCTION_SIDE_GAIN,
  captureKaraokeSources,
  displayAudioOptions,
  microphoneAudioOptions,
  reduceCenteredFrame,
} from "../packages/audio-engine/src/source-capture.ts";

test("immediate karaoke path strongly removes centred vocals and keeps stereo ambience", () => {
  const centred = reduceCenteredFrame(1, 1);
  assert.equal(centred.left, CENTER_REDUCTION_MID_GAIN);
  assert.equal(centred.right, CENTER_REDUCTION_MID_GAIN);
  assert.ok(Math.abs(centred.left) <= 0.03, "centred material must be reduced by at least 97%");

  const side = reduceCenteredFrame(1, -1);
  assert.equal(side.left, CENTER_REDUCTION_SIDE_GAIN);
  assert.equal(side.right, -CENTER_REDUCTION_SIDE_GAIN);
});

test("tab capture requests audio and suppresses only the browser's duplicate playback", () => {
  const options = displayAudioOptions();
  assert.equal(options.video, true);
  assert.equal(options.audio.suppressLocalAudioPlayback, true);
  assert.equal(options.audio.echoCancellation, false);
  assert.equal(options.audio.noiseSuppression, false);
});

test("microphone capture is optional and keeps voice processing disabled", () => {
  const options = microphoneAudioOptions();
  assert.equal(options.audio.echoCancellation, false);
  assert.equal(options.audio.noiseSuppression, false);
  assert.equal(options.audio.autoGainControl, false);
  assert.equal(options.audio.channelCount, 1);
});

test("does not request microphone permission when the switch is off", async (context) => {
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const originalMediaStream = globalThis.MediaStream;
  const audioTrack = { kind: "audio", stop() {} };
  const videoTrack = { kind: "video", stopped: false, stop() { this.stopped = true; } };
  const displayStream = {
    getAudioTracks: () => [audioTrack],
    getVideoTracks: () => [videoTrack],
    getTracks: () => [audioTrack, videoTrack],
  };
  let microphoneRequests = 0;

  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        getDisplayMedia: async () => displayStream,
        getUserMedia: async () => { microphoneRequests += 1; return null; },
      },
    },
  });
  globalThis.MediaStream = class MediaStreamMock {
    constructor(tracks) { this.tracks = tracks; }
    getAudioTracks() { return this.tracks.filter((track) => track.kind === "audio"); }
    getVideoTracks() { return this.tracks.filter((track) => track.kind === "video"); }
    getTracks() { return this.tracks; }
  };
  context.after(() => {
    if (navigatorDescriptor) Object.defineProperty(globalThis, "navigator", navigatorDescriptor);
    else delete globalThis.navigator;
    if (originalMediaStream === undefined) delete globalThis.MediaStream;
    else globalThis.MediaStream = originalMediaStream;
  });

  const sources = await captureKaraokeSources(false);
  assert.equal(microphoneRequests, 0);
  assert.equal(sources.microphone, null);
  assert.equal(sources.music.getAudioTracks()[0], audioTrack);
  assert.equal(videoTrack.stopped, true);
});
