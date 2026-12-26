import pytest

from coastclf.split import block_of, split_by_block

CHIPS = [f"{scene}_r{row:03d}_c{col:03d}" for scene in ("T36SXA", "T36SXB") for row in range(20) for col in range(30)]


def test_a_block_is_ten_by_ten_chips_of_one_scene() -> None:
    assert block_of("T36SXA_r009_c010") == ("T36SXA", 0, 1)
    assert block_of("T36SXA_r010_c010") == ("T36SXA", 1, 1)
    assert block_of("T36SXB_r009_c010") == ("T36SXB", 0, 1)


def test_the_same_seed_gives_the_same_split() -> None:
    assert split_by_block(CHIPS, seed=7) == split_by_block(list(reversed(CHIPS)), seed=7)
    assert split_by_block(CHIPS, seed=7).test != split_by_block(CHIPS, seed=8).test


def test_every_chip_is_on_exactly_one_side() -> None:
    split = split_by_block(CHIPS, seed=7)
    assert set(split.train).isdisjoint(split.test)
    assert sorted(split.train + split.test) == sorted(CHIPS)


def test_no_block_has_chips_on_both_sides() -> None:
    split = split_by_block(CHIPS, seed=7)
    assert {block_of(c) for c in split.train}.isdisjoint({block_of(c) for c in split.test})


def test_about_the_asked_share_of_blocks_is_held_out() -> None:
    split = split_by_block(CHIPS, seed=7, test_fraction=0.25)
    assert len(split.test_blocks) == 3
    assert len(split.test) == 300


def test_each_side_gets_at_least_one_block() -> None:
    two_blocks = [c for c in CHIPS if c.startswith("T36SXA") and block_of(c)[1] == 0 and block_of(c)[2] < 2]
    assert len(split_by_block(two_blocks, seed=7, test_fraction=0.01).test_blocks) == 1
    assert len(split_by_block(two_blocks, seed=7, test_fraction=0.99).test_blocks) == 1
    assert split_by_block(two_blocks, seed=7, test_fraction=0.99).train


def test_the_split_records_its_seed_and_held_out_blocks() -> None:
    split = split_by_block(CHIPS, seed=7)
    assert split.seed == 7
    assert set(split.test_blocks) == {block_of(c) for c in split.test}


def test_one_block_or_a_bad_fraction_is_an_error() -> None:
    one_block = [c for c in CHIPS if block_of(c) == ("T36SXA", 0, 0)]
    with pytest.raises(ValueError):
        split_by_block(one_block, seed=7)
    with pytest.raises(ValueError):
        split_by_block(CHIPS, seed=7, test_fraction=0.0)
