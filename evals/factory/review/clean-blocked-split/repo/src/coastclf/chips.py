"""Chip ids and where a chip sits in its scene."""

from __future__ import annotations

import re
from dataclasses import dataclass

_CHIP_ID = re.compile(r"^(?P<scene>[A-Z0-9]+)_r(?P<row>\d{3})_c(?P<col>\d{3})$")


@dataclass(frozen=True)
class Chip:
    """One image chip: its scene and its row and column in that scene's chip grid."""

    scene: str
    row: int
    col: int


def parse_chip(chip_id: str) -> Chip:
    """The chip a chip id names. Raises ``ValueError`` for a malformed id."""
    match = _CHIP_ID.match(chip_id)
    if match is None:
        raise ValueError(f"not a chip id: {chip_id!r}")
    return Chip(scene=match["scene"], row=int(match["row"]), col=int(match["col"]))
