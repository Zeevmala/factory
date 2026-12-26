import pytest

from surveyio.benchmarks import Benchmark
from surveyio.reproject import to_itm, to_utm

MARK = Benchmark("TA-17", 178_000.0, 664_000.0)


def test_a_benchmark_lands_in_utm_zone_36() -> None:
    easting, northing = to_utm(MARK)
    assert 600_000.0 < easting < 800_000.0
    assert 3_500_000.0 < northing < 3_600_000.0


def test_a_round_trip_returns_the_input_within_a_millimetre() -> None:
    easting, northing = to_itm(*to_utm(MARK))
    assert easting == pytest.approx(MARK.easting_2039, abs=0.001)
    assert northing == pytest.approx(MARK.northing_2039, abs=0.001)
