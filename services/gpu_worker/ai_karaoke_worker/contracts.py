from __future__ import annotations

from dataclasses import dataclass
from enum import StrEnum
from pathlib import Path


class SeparationMode(StrEnum):
    TWO_STEM = "two_stem"
    FOUR_STEM = "four_stem"


class QualityTier(StrEnum):
    FAST = "fast"
    STUDIO = "studio"


class StemKind(StrEnum):
    VOCALS = "vocals"
    INSTRUMENTAL = "instrumental"
    DRUMS = "drums"
    BASS = "bass"
    OTHER = "other"


@dataclass(frozen=True, slots=True)
class SeparationRequest:
    job_id: str
    source_path: Path
    output_dir: Path
    mode: SeparationMode = SeparationMode.TWO_STEM
    tier: QualityTier = QualityTier.FAST
    model_id: str | None = None


@dataclass(frozen=True, slots=True)
class StemArtifact:
    kind: StemKind
    path: Path
    format: str = "wav"


@dataclass(frozen=True, slots=True)
class SeparationResult:
    job_id: str
    model_id: str
    stems: tuple[StemArtifact, ...]
