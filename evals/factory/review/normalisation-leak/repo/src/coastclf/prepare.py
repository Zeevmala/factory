"""Standardise the features and split them by spatial block."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np

from coastclf.blocks import rows_in


@dataclass(frozen=True)
class Prepared:
    """Standardised training and test features, with the statistics that standardised them."""

    train: np.ndarray
    test: np.ndarray
    mean: np.ndarray
    std: np.ndarray


def prepare(features: np.ndarray, blocks: np.ndarray, test_blocks: frozenset[int]) -> Prepared:
    """Standardise each feature and hold out the rows of the test blocks."""
    mean = features.mean(axis=0)
    std = features.std(axis=0)
    scaled = (features - mean) / std
    held_out = rows_in(blocks, test_blocks)
    return Prepared(train=scaled[~held_out], test=scaled[held_out], mean=mean, std=std)
