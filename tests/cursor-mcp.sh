#!/usr/bin/env bash
# Opt-in network smoke test. Run from a trusted checkout, outside offline CI.
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
cli=$(command -v cursor-agent || command -v agent) || { echo "Install Cursor Agent first" >&2; exit 1; }
"$cli" --version
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
unset CURSOR_API_KEY CURSOR_CONFIG_DIR
version=$(jq -er .version "$root/mcp/package.json")
[[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || exit 1
modes=(source hosted local)
case "${1:-}" in
  --source-only) modes=(source) ;;
  '') ;;
  *) echo "Usage: $0 [--source-only]" >&2; exit 1 ;;
esac
for mode in "${modes[@]}"; do
  (
    export HOME="$tmp/$mode"
    export XDG_CONFIG_HOME="$HOME/.config" XDG_CACHE_HOME="$HOME/.cache"
    mkdir -p "$HOME/project/.cursor"
    cd "$HOME/project"
    cp "$root/docs/cursor/$mode.json" .cursor/mcp.json
    if [[ "$mode" == source ]]; then
      jq -e '. == {mcpServers:{hatchlock:{command:"node",args:["/absolute/path/to/HatchLock/mcp/index.mjs"]}}}' .cursor/mcp.json >/dev/null
      ln -s "$root" "$HOME/HatchLock source"
      jq --arg entry "$HOME/HatchLock source/mcp/index.mjs" '.mcpServers.hatchlock.args[0] = $entry' \
        "$root/docs/cursor/source.json" >.cursor/mcp.json
      expected=$'capture_baseline\ncheck_suppressions\ncompare_baseline\ndoctor\nreview_staged\nverify_file\nverify_project'
      args='check_suppressions (path, new_text, old_text)'
    elif [[ "$mode" == local ]]; then
      jq -e --arg pkg "hatchlock@$version" '. == {mcpServers:{hatchlock:{command:"npx",args:["--offline","-y",$pkg]}}}' .cursor/mcp.json >/dev/null
      npx -y "hatchlock@$version" </dev/null
      expected=$'capture_baseline\ncheck_suppressions\ncompare_baseline\ndoctor\nreview_staged\nverify_file\nverify_project'
      args='check_suppressions (path, new_text, old_text)'
    else
      jq -e '. == {mcpServers:{hatchlock:{url:"https://hatchlock.tahmid.space/mcp"}}}' .cursor/mcp.json >/dev/null
      expected=check_suppressions
      args='check_suppressions (filename, proposed, original)'
    fi
    "$cli" mcp enable hatchlock
    result=$("$cli" mcp list-tools hatchlock)
    printf '%s\n' "$result"
    if [[ "$mode" == source && "$result" != *'review_staged (project_dir)'* ]]; then
      echo "Missing staged review or unexpected arguments" >&2
      exit 1
    fi
    actual=$(sed -n 's/^- \([a-z_]*\) .*/\1/p' <<<"$result" | LC_ALL=C sort)
    if [[ "$actual" != "$expected" || "$result" != *"$args"* ]]; then
      echo "Unexpected $mode tool list or checker arguments" >&2
      exit 1
    fi
  )
done
