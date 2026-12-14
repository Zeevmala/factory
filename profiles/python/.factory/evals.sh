#!/usr/bin/env bash
# Evals: what "works" means for this project, measured, so the project manager can gate a release
# on numbers instead of impressions. The factory runs the default branch's copy of this file daily
# (pm.yml) on a read-only runner; unattended build runs cannot edit it, so the loop never grades
# itself. Every line records one check into $EVALS_OUT; see the factory's evals/README.md.
#
# Run it yourself:  FACTORY_EVALS=../factory/evals bash .factory/evals.sh && node ../factory/evals/bin/evals-report.mjs
set -uo pipefail
# shellcheck disable=SC2034  # used by the examples below once uncommented
E="${FACTORY_EVALS:-../factory/evals}/bin"
EVALS_OUT="$(realpath -m "${EVALS_OUT:-.factory-run/evals.json}")"
export EVALS_OUT
rm -f "$EVALS_OUT"

# Spatial tests the project already has, as one regression check.
# node "$E/run-check.mjs" --id geo.spatial-tests -- python -m pytest -q -m spatial

# Geometry and coordinates of each output the pipeline writes.
# node "$E/geo-check.mjs" --id geo.<output> --file <path>.geojson --bbox <minLon,minLat,maxLon,maxLat> --min-features <n>

# A number the project computes against a reference (a total, a golden route), recorded with its threshold.
# node "$E/record.mjs" --id geo.<name> --status pass --value <n> --threshold ">= <n>" --evidence "<what was compared>"

exit 0
