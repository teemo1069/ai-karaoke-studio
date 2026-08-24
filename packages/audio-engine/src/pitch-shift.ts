import { SoundTouchNode } from "@soundtouchjs/audio-worklet";
import processorUrl from "@soundtouchjs/audio-worklet/processor?url";
import { clampKeyShift } from "./key-shift";

export interface PitchShiftStage {
  readonly input: GainNode;
  readonly output: GainNode;
  setSemitones(value: number): void;
  disconnect(): void;
}

const registeredContexts = new WeakMap<BaseAudioContext, Promise<void>>();

export async function createPitchShiftStage(
  context: AudioContext,
  initialSemitones = 0,
): Promise<PitchShiftStage> {
  let registration = registeredContexts.get(context);
  if (!registration) {
    registration = SoundTouchNode.register(context, processorUrl);
    registeredContexts.set(context, registration);
  }
  await registration;

  const input = context.createGain();
  const output = context.createGain();
  const dry = context.createGain();
  const wet = context.createGain();
  const shifter = new SoundTouchNode({ context, outputChannelCount: 2 });
  shifter.pitch.value = 1;
  shifter.playbackRate.value = 1;

  input.connect(dry).connect(output);
  input.connect(shifter).connect(wet).connect(output);

  function setSemitones(value: number): void {
    const semitones = clampKeyShift(value);
    const shifted = semitones !== 0;
    const now = context.currentTime;
    shifter.pitchSemitones.cancelScheduledValues(now);
    dry.gain.cancelScheduledValues(now);
    wet.gain.cancelScheduledValues(now);
    shifter.pitchSemitones.setTargetAtTime(semitones, now, 0.015);
    dry.gain.setTargetAtTime(shifted ? 0 : 1, now, 0.02);
    wet.gain.setTargetAtTime(shifted ? 1 : 0, now, 0.02);
  }

  const initial = clampKeyShift(initialSemitones);
  shifter.pitchSemitones.value = initial;
  dry.gain.value = initial === 0 ? 1 : 0;
  wet.gain.value = initial === 0 ? 0 : 1;

  return {
    input,
    output,
    setSemitones,
    disconnect() {
      input.disconnect();
      dry.disconnect();
      shifter.port.close();
      shifter.disconnect();
      wet.disconnect();
      output.disconnect();
    },
  };
}
