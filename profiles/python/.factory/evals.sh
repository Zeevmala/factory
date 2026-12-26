#!/usr/bin/env bash
# Evals: what "works" means for this project, measured, so the project manager can gate a release
# on numbers instead of impressions. The factory runs the default branch's copy of this file daily
# (pm.yml) on a read-only runner; unattended build runs cannot edit it, so the loop never grades
# itself. Every line records one check into $EVALS_OUT; see the factory's evals/README.md.
#
# Run it yourself:  FACTORY_EVALS=../factory/evals bash .factory/evals.sh && node ../factory/evals/bin/evals-report.mjs
set -uo pipefail
# Check ids start with a department: dev, qa, data, geo, design, site, ml, pm.
# --kind regression (default) must keep passing; --kind capability is a target you are climbing.
# shellcheck disable=SC2034  # used by the examples below once uncommented
E="${FACTORY_EVALS:-../factory/evals}/bin"
# The Python tools: rasters, a model's result, a model record. Call them with the interpreter that has
# the project's libraries (uv run python, where the project uses uv), or the raster check records skip.
# shellcheck disable=SC2034  # used by the examples below once uncommented
PY="${FACTORY_EVALS:-../factory/evals}/py"
EVALS_OUT="$(realpath -m "${EVALS_OUT:-.factory-run/evals.json}")"
export EVALS_OUT
rm -f "$EVALS_OUT"

# Spatial tests the project already has, as one regression check.
# node "$E/run-check.mjs" --id geo.spatial-tests -- python -m pytest -q -m spatial

# Geometry and coordinates of each output the pipeline writes.
# node "$E/geo-check.mjs" --id geo.<output> --file <path>.geojson --bbox <minLon,minLat,maxLon,maxLat> --min-features <n>

# A number the project computes against a reference (a total, a golden route), recorded with its threshold.
# node "$E/record.mjs" --id geo.<name> --status pass --value <n> --threshold ">= <n>" --evidence "<what was compared>"

# A raster the pipeline writes: its CRS, nodata, extent and share of valid cells; for a class raster, only the
# legend's codes (which catches classes resampled with anything but nearest). Needs rasterio; skips without it.
# python3 "$PY/raster_check.py" --id geo.<product> --file <path>.tif --crs EPSG:<code> --bbox <minLon,minLat,maxLon,maxLat> [--classes 0,10,20] [--cog]

# The result: a metric against a stated baseline on held-out data, over several seeds. The project writes
# the record (factory-result/1) when it evaluates; this judges it. This is release gate item 11.
# python3 "$PY/result_check.py" --id ml.result --file <path>/result.json

# The record of each model the project ships: a STAC Item with the Machine Learning Model extension.
# python3 "$PY/model_check.py" --id ml.model --file <path>/<model>.json

exit 0
