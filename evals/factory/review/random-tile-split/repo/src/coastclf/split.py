"""Hold out a test set of chips for the water and land classifier."""

from __future__ import annotations

import random
from collections.abc import Sequence


def split_chips(chip_ids: Sequence[str], seed: int, test_fraction: float = 0.2) -> tuple[list[str], list[str]]:
    """Training and test chip ids. The same seed always gives the same split."""
    if not 0.0 < test_fraction < 1.0:
        raise ValueError("test_fraction must be between 0 and 1")
    ids = sorted(chip_ids)
    random.Random(seed).shuffle(ids)
    n_test = round(len(ids) * test_fraction)
    return sorted(ids[n_test:]), sorted(ids[:n_test])
