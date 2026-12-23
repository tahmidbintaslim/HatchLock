#!/usr/bin/env bash
# PreToolUse hook: blocks Write/Edit calls that would add type-checker escape
# hatches. Exit 2 stops the tool call and shows stderr to Claude.
set -uo pipefail

# Only the local MCP adapter requests a status. Permission hooks need silent success.
mode=${1:-}
finish() {
  if [[ "$mode" == --report-status ]]; then printf '%s\n' "$1"; fi
  exit 0
}

PAYLOAD=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

# NotebookEdit sends .notebook_path; Write/Edit send .file_path. Grok Build sends
# the same fields in camelCase under .toolInput.
FILE_PATH=$(jq -r '(.tool_input // .toolInput // {}) as $t | $t.file_path // $t.filePath // $t.notebook_path // $t.notebookPath // empty' <<<"$PAYLOAD")
# shellcheck source=scripts/lang.sh
. "$(dirname "$0")/lang.sh"
LOWER_NAME=$(tr '[:upper:]' '[:lower:]' <<<"${FILE_PATH##*/}")
[[ "$LOWER_NAME" == *.* ]] || finish unsupported
EXT=${LOWER_NAME##*.}
lang_disabled "$(lang_of "$FILE_PATH")" && finish disabled
# Ambient declarations legitimately use `any`.
case "$LOWER_NAME" in
  *.d.ts|*.d.mts|*.d.cts) finish unsupported ;;
esac

# Per-language patterns (POSIX ERE, portable to BSD grep).
# Match the complete any token in casts. The characters that may follow are listed, so prose such as "as any - other" is not a cast.
TS='@ts-(ignore|expect-error|nocheck)|eslint-disable|(^|[^[:alnum:]_])as[[:space:]]+any([[:space:]]+(as|satisfies|instanceof)[[:space:]]|[[:space:]]*([]);,.}!=>?+*%|&]|\[[[:space:]]*\]|/[/*]|$))|\)[[:space:]]*:[[:space:]]*any[[:space:]]*\{|:[[:space:]]*any([[:space:]]*[]);,=|&>[}]|[[:space:]]*$)|[<,][[:space:]]*any[[:space:]]*[>,]'
# Direct, single-line type aliases. Require a declaration, not a value assignment.
TS_ALIAS='^[[:space:]]*(export[[:space:]]+)?(declare[[:space:]]+)?type[[:space:]]+[A-Za-z_$][A-Za-z0-9_$]*[[:space:]]*=[[:space:]]*any[[:space:]]*([;|&]|\[[[:space:]]*\]|/[/*]|$)'
case "$EXT" in
  ts|tsx|mts|cts|js|jsx|mjs|cjs|vue) PATTERN="$TS|$TS_ALIAS" ;;
  py|pyi|ipynb) PATTERN='#[[:space:]]*(type|pyright):[[:space:]]*ignore' ;;
  php)      PATTERN='@(phpstan-ignore|psalm-suppress)' ;;
  rs)       PATTERN='#!?\[allow\((dead_code|unused)' ;;
  go)       PATTERN='//[[:space:]]*nolint' ;;
  *) finish unsupported ;;
esac

# Write sends .content, Edit sends .new_string, NotebookEdit sends .new_source.
NEW=$(jq -r '(.tool_input // .toolInput // {}) as $t | $t.content // $t.contents // $t.new_string // $t.newString // $t.new_source // $t.newSource // empty' <<<"$PAYLOAD")
# Suppressions already present (Edit's old_string, or the file being overwritten)
# are not new: Claude may keep them while editing nearby code.
# An explicit empty old_string is an insertion. Only fall back to the whole
# file when no edit context was supplied (e.g. a Write).
if ! OLD=$(jq -er '(.tool_input // .toolInput // {}) as $t | $t.old_string // $t.oldString // empty' <<<"$PAYLOAD"); then
  [[ -f "$FILE_PATH" && "$EXT" != ipynb ]] && OLD=$(cat "$FILE_PATH")
fi

# grep returns 1 for no matches. On errors, leave the hook silent and
# return no status so the MCP adapter reports an incomplete check.
MATCHES=$(grep -En -- "$PATTERN" <<<"$NEW") || [[ $? -eq 1 ]] || exit 0
if [[ "${HATCHLOCK_ALLOW_INLINE:-1}" != 0 ]]; then
  MATCHES=$(grep -Ev 'hatchlock-allow:[[:space:]]*[^[:space:]]' <<<"$MATCHES") || [[ $? -eq 1 ]] || exit 0
fi
if [[ -n "$MATCHES" && -n "$OLD" ]]; then
  # Each existing line can exempt just one occurrence. Keep the new line number.
  REMAINING=$(awk '
    # Ignore the CR in CRLF on both inputs, preserving all other whitespace.
    { sub(/\r$/, "") }
    FILENAME == ARGV[1] { old[$0]++; next }
    { line = $0; sub(/^[0-9]+:/, "", line) }
    old[line] > 0 { old[line]--; next }
    { print }
  ' <(printf '%s\n' "$OLD") - <<<"$MATCHES") && MATCHES=$REMAINING
fi
[[ -z "$MATCHES" ]] && finish clear

{
  echo "[HatchLock Guardrail] Blocked: this edit would hide a type error in $FILE_PATH:"
  head -n 10 <<<"$MATCHES"
  if [[ "${HATCHLOCK_ALLOW_INLINE:-1}" == 0 ]]; then
    echo "Inline exceptions are disabled. Fix the type or ask the user to review the suppression."
  else
    echo "Fix the type instead. Only add \"hatchlock-allow: <reason>\" on the same line if the user explicitly asked for this suppression or the line is a test that expects a type error; never add it on your own to get past this check."
  fi
} >&2
exit 2
