"""Spatial blocks: the unit a split holds out."""

from __future__ import annotations

import numpy as np


def rows_in(blocks: np.ndarray, wanted: frozenset[int]) -> np.ndarray:
    """A boolean mask of the rows whose block id is one of the wanted ids."""
    return np.isin(blocks, sorted(wanted))
