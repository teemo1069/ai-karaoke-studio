import pytest

from app.domain import JobState, assert_transition


def test_happy_path_transition_is_allowed():
    assert_transition(JobState.SEPARATING, JobState.POSTPROCESSING)


def test_illegal_transition_is_rejected():
    with pytest.raises(ValueError):
        assert_transition(JobState.QUEUED, JobState.READY)
