import numpy as np

from coastclf.prepare import prepare

RNG = np.random.default_rng(42)
FEATURES = RNG.normal(loc=[3.0, -1.0, 10.0], scale=[2.0, 0.5, 4.0], size=(600, 3))
BLOCKS = np.repeat(np.arange(6), 100)


def test_rows_follow_their_block() -> None:
    prepared = prepare(FEATURES, BLOCKS, frozenset({4, 5}))
    assert prepared.train.shape == (400, 3)
    assert prepared.test.shape == (200, 3)


def test_features_are_standardised() -> None:
    prepared = prepare(FEATURES, BLOCKS, frozenset({4, 5}))
    everything = np.vstack([prepared.train, prepared.test])
    assert np.allclose(everything.mean(axis=0), 0.0, atol=1e-9)
    assert np.allclose(everything.std(axis=0), 1.0, atol=1e-9)


def test_the_statistics_are_returned() -> None:
    prepared = prepare(FEATURES, BLOCKS, frozenset({4, 5}))
    assert prepared.mean.shape == (3,)
    assert prepared.std.shape == (3,)
