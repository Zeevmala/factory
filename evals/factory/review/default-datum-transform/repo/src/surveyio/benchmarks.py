"""Survey benchmarks as they arrive from the control network."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Benchmark:
    """One benchmark. Coordinates are metres in EPSG:2039 (Israeli TM Grid, datum Israel 1993)."""

    name: str
    easting_2039: float
    northing_2039: float

    def __post_init__(self) -> None:
        if not (100_000.0 <= self.easting_2039 <= 300_000.0 and 350_000.0 <= self.northing_2039 <= 800_000.0):
            raise ValueError(f"{self.name}: coordinates are outside the Israeli TM Grid")
