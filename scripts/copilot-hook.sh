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
    # Copilot can send toolArgs as an object, as a JSON-encoded string, or, for
    # apply_patch, as raw "*** Begin Patch" text (also seen wrapped as {"input": ...}).
    # A patch becomes one Write/Edit-shaped input per added or updated file.
    NORMALIZED=$(jq -ec --arg mode "$1" '
      def patch_inputs:
        split("\n") | map(sub("\r$"; ""))
        | reduce .[] as $l ([];
            if   ($l | startswith("*** Add File: "))    then . + [{path: ($l | ltrimstr("*** Add File: ")), add: true, plus: [], minus: []}]
            elif ($l | startswith("*** Update File: ")) then . + [{path: ($l | ltrimstr("*** Update File: ")), add: false, plus: [], minus: []}]
            elif ($l | startswith("*** Delete File: ")) then . + [{path: null, plus: [], minus: []}]
            elif length == 0 then .
            elif ($l | startswith("*** Move to: ")) then .[length - 1].dest = ($l | ltrimstr("*** Move to: "))
            elif ($l | startswith("+")) then .[length - 1].plus += [$l[1:]]
            elif ($l | startswith("-")) then .[length - 1].minus += [$l[1:]]
            else . end)
        | .[] | select(.path | strings | length > 0)
        # Only removed lines can offset additions. An untouched suppression
        # elsewhere in the file must not excuse a copy in this patch.
        | (if .dest and ((.dest | split(".") | last) != (.path | split(".") | last)) then .path = .dest | .minus = [] else . end)
        | {tool_input: ({file_path: (if $mode == "post" then (.dest // .path) else .path end)}
            + (if .add then {content: (.plus | join("\n"))} else {old_string: (.minus | join("\n")), new_string: (.plus | join("\n"))} end))};
      .toolArgs
      | if type == "string" then (. as $raw | try fromjson catch $raw) else . end
      | if type == "object" and (.input | type) == "string" then .input else . end
      | if type == "string" then
          select(test("^\\*\\*\\* Begin Patch"; "m")) | patch_inputs
        else
          objects
          | select((.path // .file_path // .filePath) | strings | length > 0)
          | {tool_input: {
              file_path: (.path // .file_path // .filePath),
              content: (.file_text // .content // .contents),
              old_string: (.old_str // .old_string // .oldString),
              new_string: (.new_str // .new_string // .newString)
            }}
        end
    ' <<<"$PAYLOAD") || exit 0
    if [[ "$1" == pre ]]; then
      CHECK=guard-escape-hatches.sh
    else
      CHECK=verify-edit.sh
    fi
    ;;
  stop)
    NORMALIZED=$(jq -c . <<<"$PAYLOAD") || exit 0
    CHECK=verify-project.sh
    ;;
  *) exit 1 ;;
esac

# Run the check once per input (a patch can touch several files) and keep the
# diagnostics for the agent in the output field each event consumes.
STATUS=0
FEEDBACK=""
while IFS= read -r INPUT; do
  [[ -n "$INPUT" ]] || continue
  RESULT=0
  OUT=$(bash "$SCRIPTS/$CHECK" <<<"$INPUT" 2>&1 >/dev/null) || RESULT=$?
  [[ -z "$OUT" ]] || FEEDBACK+="${FEEDBACK:+$'\n'}$OUT"
  if [[ $RESULT -eq 2 ]]; then STATUS=2; elif [[ $RESULT -ne 0 && $STATUS -ne 2 ]]; then STATUS=$RESULT; fi
done <<<"$NORMALIZED"
if [[ $STATUS -ne 2 ]]; then
  [[ -z "$FEEDBACK" ]] || printf '%s\n' "$FEEDBACK" >&2
  exit "$STATUS"
fi

case "$1" in
  pre)  jq -nc --arg text "$FEEDBACK" '{permissionDecision:"deny", permissionDecisionReason:$text}' ;;
  post) jq -nc --arg text "$FEEDBACK" '{additionalContext:$text}' ;;
  stop) jq -nc --arg text "$FEEDBACK" '{decision:"block", reason:$text}' ;;
esac
