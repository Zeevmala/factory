# Ticket #71

Bring the land-cover raster onto the analysis grid, so it can be compared with the shoreline product cell by cell.

The raster holds class codes as `uint8`: 10 water, 20 sand, 30 built, 40 vegetation, and 0 for nodata.

## Acceptance criteria
- `to_analysis_grid(src_path, dst_path)` writes the raster in EPSG:32636 at 10 m.
- The output is `uint8` with nodata 0.
- Every output cell holds one of the input's class codes, or nodata.
