# Ticket #83

Bring the survey benchmarks into the analysis CRS, so shoreline positions can be checked against them.

## Acceptance criteria
- `to_utm(benchmark)` returns easting and northing in EPSG:32636 for a benchmark given in EPSG:2039.
- Positions agree with the published control coordinates to 1 m.
- Axis order is explicit.
- `to_itm` reverses it: a round trip returns the input within 1 mm.
