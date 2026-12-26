"""The land-cover legend."""

from __future__ import annotations

NODATA = 0
CLASSES: dict[int, str] = {10: "water", 20: "sand", 30: "built", 40: "vegetation"}


def name_of(code: int) -> str:
    """The class name for a code. Raises ``KeyError`` for a code outside the legend."""
    return CLASSES[code]
