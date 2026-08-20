from __future__ import annotations

import numpy as np
import torch
from demucs.apply import apply_model
from demucs.audio import convert_audio
from demucs.pretrained import get_model


class DemucsRealtimeSeparator:
    def __init__(self, model_name: str, device: str):
        if device.startswith("cuda") and not torch.cuda.is_available():
            raise RuntimeError("CUDA is required for realtime AI but is not available")
        self.device = torch.device(device)
        self.model = get_model(model_name).to(self.device)
        self.model.eval()
        try:
            self.vocal_index = list(self.model.sources).index("vocals")
        except ValueError as error:
            raise RuntimeError(f"Model {model_name} does not expose a vocals source") from error

    @torch.inference_mode()
    def separate(self, audio: np.ndarray, input_sample_rate: int) -> np.ndarray:
        source = torch.from_numpy(np.asarray(audio, dtype=np.float32).T).to(self.device)
        source = convert_audio(source, input_sample_rate, self.model.samplerate, self.model.audio_channels)
        reference = source.mean(0)
        mean = reference.mean()
        std = reference.std().clamp_min(1e-8)
        normalized = (source - mean) / std
        estimates = apply_model(self.model, normalized[None], shifts=0, split=False, overlap=0, progress=False)[0]
        estimates = estimates * std + mean
        accompaniment = estimates.sum(0) - estimates[self.vocal_index]
        accompaniment = convert_audio(accompaniment, self.model.samplerate, input_sample_rate, audio.shape[1])
        result = accompaniment.T.detach().float().cpu().numpy()
        if len(result) > len(audio):
            result = result[: len(audio)]
        elif len(result) < len(audio):
            result = np.pad(result, ((0, len(audio) - len(result)), (0, 0)))
        return np.ascontiguousarray(result, dtype=np.float32)
