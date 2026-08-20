from __future__ import annotations

from enum import StrEnum


class JobState(StrEnum):
    DRAFT = "draft"
    UPLOADING = "uploading"
    UPLOADED = "uploaded"
    VERIFYING = "verifying"
    PROBING = "probing"
    QUEUED = "queued"
    PREPROCESSING = "preprocessing"
    SEPARATING = "separating"
    POSTPROCESSING = "postprocessing"
    QUALITY_CHECK = "quality_check"
    ENCODING = "encoding"
    PUBLISHING = "publishing"
    READY = "ready"
    CANCEL_REQUESTED = "cancel_requested"
    CANCELLED = "cancelled"
    FAILED_RETRYABLE = "failed_retryable"
    FAILED_PERMANENT = "failed_permanent"
    EXPIRED = "expired"
    DELETED = "deleted"


TERMINAL_STATES = {JobState.READY, JobState.CANCELLED, JobState.FAILED_PERMANENT, JobState.EXPIRED, JobState.DELETED}

ALLOWED_TRANSITIONS: dict[JobState, set[JobState]] = {
    JobState.DRAFT: {JobState.UPLOADING, JobState.CANCELLED},
    JobState.UPLOADING: {JobState.UPLOADED, JobState.FAILED_RETRYABLE, JobState.CANCELLED},
    JobState.UPLOADED: {JobState.VERIFYING, JobState.EXPIRED},
    JobState.VERIFYING: {JobState.PROBING, JobState.FAILED_PERMANENT},
    JobState.PROBING: {JobState.QUEUED, JobState.FAILED_PERMANENT},
    JobState.QUEUED: {JobState.PREPROCESSING, JobState.CANCEL_REQUESTED, JobState.FAILED_RETRYABLE},
    JobState.PREPROCESSING: {JobState.SEPARATING, JobState.CANCEL_REQUESTED, JobState.FAILED_RETRYABLE},
    JobState.SEPARATING: {JobState.POSTPROCESSING, JobState.CANCEL_REQUESTED, JobState.FAILED_RETRYABLE},
    JobState.POSTPROCESSING: {JobState.QUALITY_CHECK, JobState.FAILED_RETRYABLE},
    JobState.QUALITY_CHECK: {JobState.ENCODING, JobState.FAILED_RETRYABLE, JobState.FAILED_PERMANENT},
    JobState.ENCODING: {JobState.PUBLISHING, JobState.FAILED_RETRYABLE},
    JobState.PUBLISHING: {JobState.READY, JobState.FAILED_RETRYABLE},
    JobState.CANCEL_REQUESTED: {JobState.CANCELLED},
    JobState.FAILED_RETRYABLE: {JobState.QUEUED, JobState.FAILED_PERMANENT},
    JobState.READY: {JobState.EXPIRED, JobState.DELETED},
    JobState.CANCELLED: {JobState.DELETED},
    JobState.FAILED_PERMANENT: {JobState.DELETED},
    JobState.EXPIRED: {JobState.DELETED},
    JobState.DELETED: set(),
}


def assert_transition(current: JobState, target: JobState) -> None:
    if target not in ALLOWED_TRANSITIONS[current]:
        raise ValueError(f"Illegal job transition: {current} -> {target}")
