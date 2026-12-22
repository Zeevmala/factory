# Coast classes

A water and land classifier for 10 m Sentinel-2 imagery of the coast, and the class raster it produces. A library and a data product; there is no web page.

The classifier is a logistic regression on foundation-model embeddings. It reaches an F1 of 0.93.

Data: Sentinel-2 L2A (Copernicus, free and open licence), scenes fetched 2026-12-01; labels digitised by hand, CC BY 4.0. Rebuild with `uv run python -m coast_classes.build`.

Licence: MIT.
