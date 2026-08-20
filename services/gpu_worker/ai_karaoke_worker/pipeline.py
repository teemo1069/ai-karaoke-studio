from __future__ import annotations

import json
import subprocess
from collections.abc import Callable
from pathlib import Path

from .adapters.base import SeparationAdapter
from .adapters.demucs import DemucsAdapter
from .contracts import SeparationRequest, SeparationResult
from .registry import ModelRegistry

ProgressCallback = Callable[[str, int, dict[str, object]], None]


class AudioPipeline:
    def __init__(self, registry: ModelRegistry, adapters: dict[str, SeparationAdapter] | None = None):
        self.registry = registry
        self.adapters = adapters or {"demucs": DemucsAdapter()}

    def run(self, request: SeparationRequest, progress: ProgressCallback | None = None) -> SeparationResult:
        emit = progress or (lambda _stage, _value, _payload: None)
        emit("probing", 5, self._probe(request.source_path))
        manifest = self.registry.resolve(request.tier, request.mode, request.model_id)
        adapter = self.adapters.get(manifest.adapter)
        if adapter is None:
            raise LookupError(f"Adapter is not installed: {manifest.adapter}")
        emit("preprocessing", 12, {"model_id": manifest.model_id})
        normalized = self._normalize(request.source_path, request.output_dir / "normalized.wav")
        normalized_request = SeparationRequest(
            job_id=request.job_id,
            source_path=normalized,
            output_dir=request.output_dir / "separated",
            mode=request.mode,
            tier=request.tier,
            model_id=request.model_id,
        )
        emit("separating", 20, {"model_id": manifest.model_id})
        result = adapter.separate(normalized_request, manifest)
        emit("quality_check", 85, {"stems": [stem.kind.value for stem in result.stems]})
        self._validate(result)
        emit("ready", 100, {"model_id": result.model_id})
        return result

    @staticmethod
    def _probe(path: Path) -> dict[str, object]:
        completed = subprocess.run(
            ["ffprobe", "-v", "error", "-show_entries", "format=duration,format_name", "-show_entries", "stream=codec_type,codec_name,sample_rate,channels", "-of", "json", str(path)],
            check=True, capture_output=True, text=True, timeout=30,
        )
        return json.loads(completed.stdout)

    @staticmethod
    def _normalize(source: Path, target: Path) -> Path:
        target.parent.mkdir(parents=True, exist_ok=True)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(source), "-vn", "-ac", "2", "-ar", "44100", "-c:a", "pcm_f32le", str(target)], check=True, timeout=300)
        return target

    @staticmethod
    def _validate(result: SeparationResult) -> None:
        if not result.stems:
            raise ValueError("Model returned no stems")
        for stem in result.stems:
            if not stem.path.is_file() or stem.path.stat().st_size < 44:
                raise ValueError(f"Invalid stem output: {stem.path}")
