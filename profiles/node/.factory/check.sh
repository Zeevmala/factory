#!/usr/bin/env bash
# The gate. A session runs this before it opens a pull request, and the project's
# own CI can call it. Exit non-zero to fail.
# Keep it deterministic: no live Firebase, Mapbox or other network calls.
set -euo pipefail
export CI=true
APP_DIR=.   # monorepo: the folder that holds package.json, e.g. apps/web
cd "$APP_DIR"

npm run --if-present lint
npm run --if-present typecheck
npm run test
npm run --if-present build
