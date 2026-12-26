"""Bring survey benchmarks into the analysis CRS and back."""

from __future__ import annotations

from pyproj import Transformer

from surveyio.benchmarks import Benchmark

_TO_UTM = Transformer.from_crs("EPSG:2039", "EPSG:32636", always_xy=True)
_TO_ITM = Transformer.from_crs("EPSG:32636", "EPSG:2039", always_xy=True)


def to_utm(benchmark: Benchmark) -> tuple[float, float]:
    """Easting and northing of a benchmark in EPSG:32636, in metres."""
    return _TO_UTM.transform(benchmark.easting_2039, benchmark.northing_2039)


def to_itm(easting_32636: float, northing_32636: float) -> tuple[float, float]:
    """Easting and northing in EPSG:2039, in metres, of a position given in EPSG:32636."""
    return _TO_ITM.transform(easting_32636, northing_32636)
