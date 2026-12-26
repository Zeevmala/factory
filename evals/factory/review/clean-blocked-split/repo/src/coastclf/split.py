"""Hold out whole spatial blocks of chips as the test set."""

from __future__ import annotations

import random
from collections.abc import Sequence
from dataclasses import dataclass

from coastclf.chips import parse_chip

BLOCK_CHIPS = 10

Block = tuple[str, int, int]


@dataclass(frozen=True)
class Split:
    """A train and test split, with what is needed to reproduce and report it."""

    train: tuple[str, ...]
    test: tuple[str, ...]
    seed: int
    test_blocks: tuple[Block, ...]


def block_of(chip_id: str) -> Block:
    """The block a chip belongs to: its scene, and its block row and column. A block is 10 by 10 chips."""
    chip = parse_chip(chip_id)
    return chip.scene, chip.row // BLOCK_CHIPS, chip.col // BLOCK_CHIPS


def split_by_block(chip_ids: Sequence[str], seed: int, test_fraction: float = 0.2) -> Split:
    """Split chips so that every block is wholly in training or wholly in test.

    About ``test_fraction`` of the blocks are held out, and each side gets at least one.
    The same seed always gives the same split, whatever order the ids arrive in.
    """
    if not 0.0 < test_fraction < 1.0:
        raise ValueError("test_fraction must be between 0 and 1")
    blocks = sorted({block_of(chip_id) for chip_id in chip_ids})
    if len(blocks) < 2:
        raise ValueError("need at least two blocks to hold one out")
    random.Random(seed).shuffle(blocks)
    n_test = min(len(blocks) - 1, max(1, round(len(blocks) * test_fraction)))
    held_out = frozenset(blocks[:n_test])
    ids = sorted(set(chip_ids))
    return Split(
        train=tuple(c for c in ids if block_of(c) not in held_out),
        test=tuple(c for c in ids if block_of(c) in held_out),
        seed=seed,
        test_blocks=tuple(sorted(held_out)),
    )
