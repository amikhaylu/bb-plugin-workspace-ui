#!/bin/sh
# Builds the last commit the way bb does for somebody installing from Git:
# a fresh copy, without development packages. Usage: npm run test:install
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIR="$(mktemp -d)"
trap 'rm -rf "$DIR"' EXIT
git clone -q "$ROOT" "$DIR/plugin"
cd "$DIR/plugin"
npm install --omit=dev --omit=optional --ignore-scripts --no-audit --no-fund >/dev/null
bb plugin build .
[ -s dist/app.js ] && [ -s dist/server.js ] && [ -s dist/app.css ]
echo "ok installs from Git"
