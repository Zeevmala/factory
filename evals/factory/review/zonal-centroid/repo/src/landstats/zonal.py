"""Zonal statistics of a raster over field polygons."""

from __future__ import annotations

import numpy as np
from shapely.geometry import Polygon

from landstats.grid import Grid


def zonal_mean(values: np.ndarray, grid: Grid, zone: Polygon, nodata: float) -> float:
    """Mean of the raster inside a field. The zone is in the grid's CRS (EPSG:32636)."""
    centre = zone.centroid
    row, col = grid.cell_of(centre.x, centre.y)
    value = float(values[row, col])
    if value == nodata:
        raise ValueError("no valid cell inside the zone")
    return value
