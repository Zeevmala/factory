import numpy as np

from coastclf.blocks import rows_in


def test_rows_in_marks_the_wanted_blocks() -> None:
    blocks = np.array([1, 1, 2, 3, 3])
    assert rows_in(blocks, frozenset({1, 3})).tolist() == [True, True, False, True, True]
