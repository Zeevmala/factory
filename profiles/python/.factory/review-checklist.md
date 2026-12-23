# Review checklist (geospatial Python, GeoAI)

A violation of any item is a blocking finding, except an item that starts with `(observe)`: the reviewer reports those without blocking, and you remove the mark once the weekly digest shows the item is right when it fires.

## Spatial correctness
- Every dataset entering a function has a known CRS. No `set_crs` to silence a warning, and no reprojection whose source CRS is assumed.
- Lengths, areas and buffers are computed in a projected CRS suited to the extent and the data, the one this project names in `docs/brain/DECISIONS.md`, never in EPSG:4326 degrees.
- (observe) Datum changes: a change of datum names its operation (an EPSG operation code or an explicit PROJ pipeline) and is not left to the library's default pick. Two operations for the same pair of datums can land metres apart.
- Axis order is explicit wherever coordinates cross a library boundary (pyproj `always_xy=True`, PostGIS, GeoJSON).
- Geometries are validated before overlay or area operations, and the repair path is deliberate.
- Raster reads respect nodata and masks. Resampling method matches the data: nearest for classes, never bilinear.
- (observe) Property tests: new or changed code that computes on geometries, rasters or coordinates has a Hypothesis test for each invariant it is meant to hold (round trip within a stated tolerance, non-negative area, containment), with the input domain stated in the strategy and the run derandomised.
- Row-by-row Python loops over geometries are replaced by vectorised or database-side operations where the data is not tiny.

## Model and evaluation
- A random split of neighbouring pixels, chips or tiles is never a test set. Neighbours look alike, so the score measures memory of a place.
- (observe) Question before split: the evaluation says what its score is meant to tell, and the split follows. How the model does somewhere it has not seen: spatially blocked train, validation and test sets. How accurate a map is over its own area: reference points drawn by probability sampling. Change over time: sets separated in time as well.
- Statistics used for normalisation come from the training split only.
- Seeds are fixed and recorded. A reported metric names its dataset, split and sample count.
- (observe) Baseline and repeats: a reported gain is measured against a stated baseline (the simple method the model has to beat) on the same test set, over several seeds, and is larger than the spread between them.
- (observe) Test set read once: hyperparameters and thresholds are chosen on validation data, never on the test set.
- No model weights, embeddings or imagery are committed. Data is referenced by path or URI.
- (observe) Model record: a model the project ships has a STAC Item with the Machine Learning Model extension (bands, value scaling, tasks, the artifact's address and checksum).

## Database and LLM boundary
- SQL is parameterised. No string-built SQL from user or model output.
- Any SQL written by a model runs under a read-only role with a statement timeout and a row limit.
- Text retrieved from documents or the database is passed to the model as data and cannot change which tools it may call.
- Hebrew and English paths are both covered by a test when a change touches text handling.
