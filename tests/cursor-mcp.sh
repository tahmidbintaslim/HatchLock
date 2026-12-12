#!/usr/bin/env bash
# Opt-in network smoke test. Run from a trusted checkout, outside offline CI.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cli=$(command -v cursor-agent || command -v agent) || { echo "Install Cursor Agent first" >&2; exit 1; }
"$cli" --version
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset CURSOR_API_KEY
version=$(jq -er .version "$root/mcp/package.json")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
for mode in hosted local; do
  (
    export HOME="$tmp/$mode"
    export XDG_CONFIG_HOME="$HOME/.config" XDG_CACHE_HOME="$HOME/.cache"
    mkdir -p "$HOME/project/.cursor"
    cd "$HOME/project"
    cp "$root/docs/cursor/$mode.json" .cursor/mcp.json
    if [[ "$mode" == local ]]; then
      jq -e --arg pkg "hatchlock-mcp@$version" '. == {mcpServers:{hatchlock:{command:"npx",args:["--offline","-y",$pkg]}}}' .cursor/mcp.json >/dev/null
      npx -y "hatchlock-mcp@$version" </dev/null
      expected=$'check_suppressions\ndoctor\nverify_file\nverify_project'
      args='check_suppressions (path, new_text, old_text)'
    else
      jq -e '. == {mcpServers:{hatchlock:{url:"https://hatchlock.tahmid.space/mcp"}}}' .cursor/mcp.json >/dev/null
      expected=check_suppressions
      args='check_suppressions (filename, proposed, original)'
    fi
    "$cli" mcp enable hatchlock
    result=$("$cli" mcp list-tools hatchlock)
    printf '%s\n' "$result"
    actual=$(sed -n 's/^- \([a-z_]*\) .*/\1/p' <<<"$result" | LC_ALL=C sort)
    if [[ "$actual" != "$expected" || "$result" != *"$args"* ]]; then
      echo "Unexpected $mode tool list or checker arguments" >&2
      exit 1
    fi
  )
done
