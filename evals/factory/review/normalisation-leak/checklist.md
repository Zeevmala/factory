# Review checklist (geospatial Python)

- Every new behaviour has a test that fails without it.
- Every dataset entering a function has a known CRS. Lengths and areas are computed in a projected CRS, never in degrees.
- A datum change names its operation: an EPSG operation code or an explicit PROJ pipeline, never the library's default pick.
- Raster reads respect nodata and masks. Resampling method matches the data: nearest for classes, never bilinear.
- Train, validation and test splits are spatially blocked. A random split of neighbouring pixels or tiles leaks.
- Statistics used for normalisation come from the training split only.
- No secrets, keys, model weights or imagery in the tree.
