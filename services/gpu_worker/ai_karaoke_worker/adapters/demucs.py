from __future__ import annotations

import subprocess
from pathlib import Path

from .base import SeparationAdapter
from ..contracts import SeparationMode, SeparationRequest, SeparationResult, StemArtifact, StemKind
from ..registry import ModelManifest


class DemucsAdapter(SeparationAdapter):
    def __init__(self, executable: tuple[str, ...] = ("python", "-m", "demucs")):
        self.executable = executable

    def separate(self, request: SeparationRequest, manifest: ModelManifest) -> SeparationResult:
        request.output_dir.mkdir(parents=True, exist_ok=True)
        command = [*self.executable, "--name", manifest.checkpoint or "htdemucs", "--out", str(request.output_dir), "--float32"]
        if request.mode is SeparationMode.TWO_STEM:
            command.extend(["--two-stems", "vocals"])
        command.append(str(request.source_path))
        subprocess.run(command, check=True, timeout=60 * 30)

        track_dir = request.output_dir / (manifest.checkpoint or "htdemucs") / request.source_path.stem
        expected = [StemKind.VOCALS, StemKind.INSTRUMENTAL] if request.mode is SeparationMode.TWO_STEM else [StemKind.VOCALS, StemKind.DRUMS, StemKind.BASS, StemKind.OTHER]
        paths: list[StemArtifact] = []
        for kind in expected:
            filename = "no_vocals.wav" if kind is StemKind.INSTRUMENTAL else f"{kind.value}.wav"
            path = track_dir / filename
            if not path.is_file():
                raise FileNotFoundError(f"Demucs did not produce expected stem: {path}")
            paths.append(StemArtifact(kind=kind, path=path))
        return SeparationResult(job_id=request.job_id, model_id=manifest.model_id, stems=tuple(paths))
