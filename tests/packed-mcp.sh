#!/usr/bin/env bash
# Run against a real npm install, without leaving prepack copies in mcp/.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
build="$tmp/build"
consumer="$tmp/consumer project"
mkdir -p "$build" "$consumer"
cd "$root"
tar --exclude=node_modules --exclude='*.tgz' -cf - mcp scripts skills LICENSE | tar -xf - -C "$build"
(cd "$build/mcp" && npm pack --silent --pack-destination "$consumer")

cd "$consumer"
printf '%s\n' '{"private":true}' >package.json
npm install --ignore-scripts --no-audit --no-fund ./hatchlock-mcp-*.tgz
test -x node_modules/.bin/hatchlock-mcp
HATCHLOCK_TEST_INSTALL="$consumer" node --test "$root/mcp/test.mjs"
