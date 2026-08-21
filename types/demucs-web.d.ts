declare module "demucs-web" {
  import type * as Ort from "onnxruntime-web";

  export type StereoStem = {
    left: Float32Array;
    right: Float32Array;
  };

  export type SeparationResult = {
    drums: StereoStem;
    bass: StereoStem;
    other: StereoStem;
    vocals: StereoStem;
  };

  export type ProgressInfo = {
    progress: number;
    currentSegment: number;
    totalSegments: number;
  };

  export const CONSTANTS: {
    SAMPLE_RATE: number;
    FFT_SIZE: number;
    HOP_SIZE: number;
    TRAINING_SAMPLES: number;
    MODEL_SPEC_BINS: number;
    MODEL_SPEC_FRAMES: number;
    SEGMENT_OVERLAP: number;
    TRACKS: readonly ["drums", "bass", "other", "vocals"];
    DEFAULT_MODEL_URL: string;
  };

  export class DemucsProcessor {
    constructor(options: {
      ort: typeof Ort;
      modelPath?: string;
      sessionOptions?: Ort.InferenceSession.SessionOptions;
      onProgress?: (progress: ProgressInfo) => void;
      onLog?: (phase: string, message: string) => void;
      onDownloadProgress?: (loaded: number, total: number) => void;
    });
    loadModel(pathOrBuffer?: string | ArrayBuffer): Promise<Ort.InferenceSession>;
    separate(left: Float32Array, right: Float32Array): Promise<SeparationResult>;
  }
}
