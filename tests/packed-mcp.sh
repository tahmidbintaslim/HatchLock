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

# Reproduce an upgraded checkout with outdated prepack copies. Never alter the
# caller's checkout. The already-built tarball must still work independently.
test ! -e "$build/mcp/node_modules"
ln -s "$root/mcp/node_modules" "$build/mcp/node_modules"
printf '%s\n' 'exit 0' >"$build/mcp/scripts/verify-edit.sh"
printf '%s\n' 'stale skill' >>"$build/mcp/skills/doctor/SKILL.md"
node "$build/mcp/setup.mjs" >/dev/null
node --test --test-name-pattern='serves all six skill files' "$build/mcp/test.mjs"

cd "$consumer"
printf '%s\n' '{"private":true}' >package.json
npm install --ignore-scripts --no-audit --no-fund ./hatchlock-mcp-*.tgz
test -x node_modules/.bin/hatchlock-mcp
HATCHLOCK_TEST_INSTALL="$consumer" node --test "$root/mcp/test.mjs"
