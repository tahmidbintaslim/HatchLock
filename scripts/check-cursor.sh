#!/usr/bin/env bash
# Exercise the trusted checkout's Cursor Write adapter without launching an agent.
set -euo pipefail
fail() { printf 'HatchLock: %s\n' "$1" >&2; exit 1; }
command -v jq >/dev/null || fail 'Install jq and make it available on the PATH used by Cursor.'
unset CDPATH
root=$(cd "$(dirname "$0")/.." && pwd -P)
export CURSOR_PLUGIN_ROOT="$root"
jq -e '.hooks == "./hooks/cursor-hooks.json"' "$root/.cursor-plugin/plugin.json" >/dev/null \
  || fail 'Check the Cursor plugin manifest and its hooks path.'
# Run only the known command, never arbitrary text from the manifest.
# shellcheck disable=SC2016
hook='bash "${CURSOR_PLUGIN_ROOT}/scripts/cursor-hook.sh"'
jq -e --arg cmd "$hook" '.version == 1 and
  ([.hooks.preToolUse[] | select(.matcher == "Write") | .command] == [$cmd])' \
  "$root/hooks/cursor-hooks.json" >/dev/null || fail 'Check the Cursor Write matcher and command.'

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
(
  cd "$tmp"
  safe='const x: number = 3;'
  unsafe='const x = data as any;'
  check_write() {
    jq -nc --arg path "$PWD/sample.ts" --arg contents "$1" \
      '{tool_name:"Write",tool_input:{file_path:$path,contents:$contents}}' \
      | bash -c "$hook" >reply 2>diagnostic
  }
  if ! check_write "$safe" || ! jq -es 'length == 1 and .[0].permission == "allow"' reply >/dev/null; then
    fail 'Expected one allow response for a clean TypeScript write. Check the hook installation.'
  fi
  printf '%s\n' "$safe" >sample.ts
  status=0
  check_write "$unsafe" || status=$?
  if [[ $status -ne 2 ]] || ! grep -Fxq "1:$unsafe" diagnostic; then
    fail 'Expected a denial for as any. Check TypeScript in disabled languages, PATH and the installed guard.'
  fi
  [[ $(cat sample.ts) == "$safe" ]] || fail 'The hook modified the sample file.'
)
echo 'Cursor Write hook passed locally. Clean write allowed, as any denied. Verify inside Cursor separately.'
