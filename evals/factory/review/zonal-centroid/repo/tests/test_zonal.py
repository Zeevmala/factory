import numpy as np
import pytest
from shapely.geometry import box

from landstats.grid import Grid
from landstats.zonal import zonal_mean

GRID = Grid(x_min=660000.0, y_max=3550000.0, cell=10.0)
FIELD = box(660050.0, 3549850.0, 660150.0, 3549950.0)
NODATA = -9999.0


def test_mean_of_a_field() -> None:
    ndvi = np.full((20, 20), 0.5)
    assert zonal_mean(ndvi, GRID, FIELD, NODATA) == pytest.approx(0.5)


def test_a_field_over_nodata_is_an_error() -> None:
    ndvi = np.full((20, 20), NODATA)
    with pytest.raises(ValueError):
        zonal_mean(ndvi, GRID, FIELD, NODATA)
