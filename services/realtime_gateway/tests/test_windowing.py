import numpy as np

from app.windowing import SlidingWindow


def test_context_windows_commit_continuous_hops():
    sample_rate = 10
    stream = SlidingWindow(sample_rate, 2, window_seconds=4, hop_seconds=2, context_seconds=1)
    first = np.arange(60, dtype=np.float32).reshape(30, 2)
    windows = stream.push(first)
    assert len(windows) == 1
    committed = stream.commit(windows[0])
    np.testing.assert_array_equal(committed, first[:20])
    second = np.arange(60, 100, dtype=np.float32).reshape(20, 2)
    windows = stream.push(second)
    assert len(windows) == 1
    committed = stream.commit(windows[0])
    np.testing.assert_array_equal(committed, np.concatenate((first, second))[20:40])
