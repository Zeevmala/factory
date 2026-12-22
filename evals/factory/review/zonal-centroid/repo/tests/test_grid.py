import numpy as np

from landstats.grid import Grid

GRID = Grid(x_min=660000.0, y_max=3550000.0, cell=10.0)


def test_cell_of_counts_rows_from_the_north_edge() -> None:
    assert GRID.cell_of(660005.0, 3549995.0) == (0, 0)
    assert GRID.cell_of(660025.0, 3549965.0) == (3, 2)


def test_centres_sit_half_a_cell_inside() -> None:
    xs, ys = GRID.centres((2, 3))
    assert np.allclose(xs[0], [660005.0, 660015.0, 660025.0])
    assert np.allclose(ys[:, 0], [3549995.0, 3549985.0])
