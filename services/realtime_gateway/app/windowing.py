from __future__ import annotations

import numpy as np


class SlidingWindow:
    """Creates context-aware fixed windows and commits only their stable center."""

    def __init__(self, sample_rate: int, channels: int, window_seconds: float, hop_seconds: float, context_seconds: float):
        self.sample_rate = sample_rate
        self.channels = channels
        self.window_frames = round(window_seconds * sample_rate)
        self.hop_frames = round(hop_seconds * sample_rate)
        self.context_frames = round(context_seconds * sample_rate)
        if self.context_frames + self.hop_frames > self.window_frames:
            raise ValueError("context + hop must fit inside the inference window")
        self._buffer = np.zeros((self.context_frames, channels), dtype=np.float32)

    @property
    def buffered_frames(self) -> int:
        return len(self._buffer)

    def push(self, interleaved: np.ndarray) -> tuple[np.ndarray, ...]:
        frames = np.asarray(interleaved, dtype=np.float32).reshape(-1, self.channels)
        self._buffer = np.concatenate((self._buffer, frames), axis=0)
        windows: list[np.ndarray] = []
        while len(self._buffer) >= self.window_frames:
            windows.append(self._buffer[: self.window_frames].copy())
            self._buffer = self._buffer[self.hop_frames :]
        return tuple(windows)

    def commit(self, separated_window: np.ndarray) -> np.ndarray:
        audio = np.asarray(separated_window, dtype=np.float32).reshape(-1, self.channels)
        if len(audio) != self.window_frames:
            raise ValueError(f"separator returned {len(audio)} frames; expected {self.window_frames}")
        start = self.context_frames
        return np.ascontiguousarray(audio[start : start + self.hop_frames])
