# Ticket #64

Mean NDVI per field, for the field report.

## Acceptance criteria
- `zonal_mean(values, grid, zone, nodata)` returns the mean of every cell whose centre lies inside the zone.
- Nodata cells are left out of the mean.
- A zone with no valid cell inside raises `ValueError`.
