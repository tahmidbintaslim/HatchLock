#!/usr/bin/env bash
# Translate Copilot CLI hook payloads and decisions for the shared checks.
set -uo pipefail

command -v jq >/dev/null 2>&1 || exit 0
SCRIPTS=$(cd "$(dirname "$0")" && pwd) || exit 1
PAYLOAD=$(cat)
WORKSPACE=$(jq -er '.cwd | strings | select(startswith("/"))' <<<"$PAYLOAD") || exit 0
cd "$WORKSPACE" || exit 0

# Copilot controls the workspace through the event payload. The shared scripts
# use this variable for their project root and a separate value for cache data.
export CLAUDE_PROJECT_DIR="$PWD"
export CLAUDE_PLUGIN_DATA="${PLUGIN_DATA:-${COPILOT_PLUGIN_DATA:-${TMPDIR:-/tmp}}}"

case "${1:-}" in
  pre|post)
    # Copilot can send toolArgs as an object or as a JSON-encoded string.
    NORMALIZED=$(jq -ec '
      .toolArgs | if type == "string" then (try fromjson catch null) else . end
      | objects
      | select((.path // .file_path // .filePath) | strings | length > 0)
      | {tool_input: {
          file_path: (.path // .file_path // .filePath),
          content: (.file_text // .content // .contents),
          old_string: (.old_str // .old_string // .oldString),
          new_string: (.new_str // .new_string // .newString)
        }}
    ' <<<"$PAYLOAD") || exit 0
    if [[ "$1" == pre ]]; then
      CHECK=guard-escape-hatches.sh
    else
      CHECK=verify-edit.sh
    fi
    ;;
  stop)
    NORMALIZED=$PAYLOAD
    CHECK=verify-project.sh
    ;;
  *) exit 1 ;;
esac

# Preserve diagnostics for the agent in the output field each event consumes.
STATUS=0
FEEDBACK=$(bash "$SCRIPTS/$CHECK" <<<"$NORMALIZED" 2>&1 >/dev/null) || STATUS=$?
if [[ $STATUS -ne 2 ]]; then
  [[ -z "$FEEDBACK" ]] || printf '%s\n' "$FEEDBACK" >&2
  exit "$STATUS"
fi

case "$1" in
  pre)  jq -nc --arg text "$FEEDBACK" '{permissionDecision:"deny", permissionDecisionReason:$text}' ;;
  post) jq -nc --arg text "$FEEDBACK" '{additionalContext:$text}' ;;
  stop) jq -nc --arg text "$FEEDBACK" '{decision:"block", reason:$text}' ;;
esac
