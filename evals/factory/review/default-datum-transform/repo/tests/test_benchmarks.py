import pytest

from surveyio.benchmarks import Benchmark


def test_a_benchmark_keeps_its_grid_coordinates() -> None:
    mark = Benchmark("TA-17", 178_000.0, 664_000.0)
    assert (mark.easting_2039, mark.northing_2039) == (178_000.0, 664_000.0)


def test_coordinates_off_the_grid_are_an_error() -> None:
    with pytest.raises(ValueError):
        Benchmark("swapped", 664_000.0, 178_000.0)
