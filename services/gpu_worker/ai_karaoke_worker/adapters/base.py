from __future__ import annotations

from abc import ABC, abstractmethod

from ..contracts import SeparationRequest, SeparationResult
from ..registry import ModelManifest


class SeparationAdapter(ABC):
    @abstractmethod
    def separate(self, request: SeparationRequest, manifest: ModelManifest) -> SeparationResult:
        raise NotImplementedError
