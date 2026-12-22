"""A north-up raster grid in a projected CRS."""

from __future__ import annotations

from dataclasses import dataclass

import numpy as np


@dataclass(frozen=True)
class Grid:
    """Georeferencing of a north-up raster. Coordinates are metres in EPSG:32636."""

    x_min: float
    y_max: float
    cell: float

    def cell_of(self, x: float, y: float) -> tuple[int, int]:
        """Row and column of the cell that contains the point (x, y)."""
        return int((self.y_max - y) // self.cell), int((x - self.x_min) // self.cell)

    def centres(self, shape: tuple[int, int]) -> tuple[np.ndarray, np.ndarray]:
        """X and Y of every cell centre, as two arrays of the raster's shape."""
        rows, cols = np.indices(shape)
        return self.x_min + (cols + 0.5) * self.cell, self.y_max - (rows + 0.5) * self.cell
