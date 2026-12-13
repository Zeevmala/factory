#!/usr/bin/env bash
# Evals: what "works" means for this project, measured, so the project manager can gate a release
# on numbers instead of impressions. The factory runs the default branch's copy of this file daily
# (pm.yml) on a read-only runner; unattended build runs cannot edit it, so the loop never grades
# itself. Every line records one check into $EVALS_OUT; see the factory's evals/README.md.
#
# Run it yourself:  FACTORY_EVALS=../factory/evals bash .factory/evals.sh && node ../factory/evals/bin/evals-report.mjs
#
# Check ids start with a department: dev, qa, data, geo, design, site, pm.
# --kind regression (default) must keep passing; --kind capability is a target you are climbing.
set -uo pipefail
E="${FACTORY_EVALS:-../factory/evals}/bin"
EVALS_OUT="$(realpath -m "${EVALS_OUT:-.factory-run/evals.json}")"
export EVALS_OUT
APP_DIR=.   # monorepo: the folder that holds package.json, e.g. apps/web
rm -f "$EVALS_OUT"
cd "$APP_DIR" || { echo "evals: no folder $APP_DIR" >&2; exit 0; }

# Build once; the size budget and the page check read the output.
node "$E/run-check.mjs" --id dev.build -- npm run --if-present build

# Geometry and coordinates of each dataset the app ships. Name the area it must stay inside.
# node "$E/geo-check.mjs" --id geo.<dataset> --file public/<file>.geojson --bbox <minLon,minLat,maxLon,maxLat> --min-features <n>

# What a visitor downloads, gzip. Start at today's size plus a margin; lower it as you trim.
[ -d dist ] && node "$E/budget-check.mjs" --id site.bundle-budget --dir dist --ext .js,.css --max-kb 500

# The page draws at phone and desktop size, with no console errors and no serious accessibility violation.
# --base is the path the site is served under (GitHub Pages: /<repo>/).
[ -d dist ] && node "$E/page-check.mjs" --dir dist --base / --prefix design.home --wait-for canvas

exit 0
