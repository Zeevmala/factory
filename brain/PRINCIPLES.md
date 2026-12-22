# Principles

How you decide. A run that faces a choice the ticket and the design do not settle applies these, and says which one it applied. A run that thinks a principle is wrong for the case writes a question to `.factory-run/BLOCKED.md` instead of ignoring it.

## Order of concerns

- 2026-11-15: Correctness before performance. A fast wrong answer is a bug.
- 2026-11-15: Challenge weak architecture. A reviewer that sees a design flaw names it even when the ticket did not ask.
- 2026-11-15: Small and boring beats clever. One module, one job.

## Code

- 2026-11-15: Code is complete and runnable. No placeholders, no "rest unchanged", no truncated files.
- 2026-11-15: Type hints on every Python signature; strict TypeScript. Docstrings on public functions and modules.
- 2026-11-15: Comments only for CRS notes, spatial edge cases and compatibility flags. Everything else is said by names and tests.

## Spatial data

- 2026-11-15: Every geometry crossing a module boundary has a known CRS. State it in the type, the schema or the function name; never assume it.
- 2026-11-15: Measure distances and areas in a projected or geodesic method that fits the extent. Never in raw degrees.
- 2026-11-15: Handle the antimeridian, empty geometries, invalid geometries and mixed geometry types explicitly, with a test for each that the code can meet.
- 2026-11-15: Prefer cloud-native formats (COG, GeoParquet, PMTiles, Zarr) for anything that is read more often than it is written.
- 2026-12-02: Test spatial invariants with generated inputs, not only hand-picked examples. New or changed code that computes on geometries, rasters or coordinates gets a property-based test for each invariant it is meant to hold: a reprojection round trip returns its input within a stated tolerance, an area is never negative, a buffer contains its source, a midpoint lies between its inputs. A run writes the cases it thought of; generated cases find the ones it did not. State the input domain (extent, CRS, valid or invalid geometries) in the generator, and fix the seed so the gate stays deterministic.

## Machine learning and EO

- 2026-11-15: Split train, validation and test spatially, not randomly. Neighbouring pixels leak.
- 2026-11-15: Record the model, the weights' source, the input bands and the CRS of every prediction product.
- 2026-11-15: No model weights or datasets in git. Reference them by URL and checksum.
- 2026-12-22: Name the question before the split. How the model does somewhere it has not seen: spatially blocked sets. How accurate a map is over its own area: reference points drawn by probability sampling. Change over time: sets separated in time as well. A random split of neighbouring pixels or chips answers none of them. (refines the 2026-11-15 line on spatial splits: blocking is right for the first question only)
- 2026-12-22: A result is a metric against a stated baseline on held-out data, repeated over seeds. A model that does not beat the simple method (a spectral index, a threshold, last year's map) is not a result, and a gain smaller than the spread between seeds is noise.
- 2026-12-22: The test set is a judge. Choose hyperparameters and thresholds on validation data and read the test set once, for the number that is reported. A loop that tunes on its test set learns to pass, like any loop that can reach its evaluator.
