#!/usr/bin/env bash
# Run once in a fresh checkout, before the gate. Install what the gate needs; nothing else.
set -euo pipefail
APP_DIR=.   # monorepo: the folder that holds package.json, e.g. apps/web
cd "$APP_DIR"

if [ -f package-lock.json ]; then
  npm ci
else
  npm install
fi
