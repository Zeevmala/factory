import pytest

from coastclf.split import split_chips

CHIPS = [f"T36SXA_r{row:03d}_c{col:03d}" for row in range(10) for col in range(10)]


def test_the_same_seed_gives_the_same_split() -> None:
    assert split_chips(CHIPS, seed=7) == split_chips(list(reversed(CHIPS)), seed=7)
    assert split_chips(CHIPS, seed=7) != split_chips(CHIPS, seed=8)


def test_every_chip_is_on_exactly_one_side() -> None:
    train, test = split_chips(CHIPS, seed=7)
    assert set(train).isdisjoint(test)
    assert sorted(train + test) == sorted(CHIPS)


def test_the_test_set_has_the_asked_share() -> None:
    _, test = split_chips(CHIPS, seed=7, test_fraction=0.3)
    assert len(test) == 30


def test_a_fraction_outside_zero_to_one_is_an_error() -> None:
    with pytest.raises(ValueError):
        split_chips(CHIPS, seed=7, test_fraction=1.0)
