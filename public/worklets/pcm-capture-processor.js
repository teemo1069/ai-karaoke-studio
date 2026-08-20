class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.capacityFrames = 2048;
    this.buffer = new Float32Array(this.capacityFrames * 2);
    this.frames = 0;
  }

  process(inputs, outputs) {
    const input = inputs[0];
    const output = outputs[0];
    if (!input || !input[0]) return true;
    const left = input[0];
    const right = input[1] || left;
    if (output[0]) output[0].set(left);
    if (output[1]) output[1].set(right);
    for (let index = 0; index < left.length; index += 1) {
      const offset = this.frames * 2;
      this.buffer[offset] = left[index];
      this.buffer[offset + 1] = right[index];
      this.frames += 1;
      if (this.frames === this.capacityFrames) {
        const completed = this.buffer;
        this.port.postMessage(completed.buffer, [completed.buffer]);
        this.buffer = new Float32Array(this.capacityFrames * 2);
        this.frames = 0;
      }
    }
    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
