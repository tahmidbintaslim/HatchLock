#!/usr/bin/env bash
# PostToolUse hook: fast, per-file syntax/type check of the file just edited.
# Whole-project compilers run once per turn in verify-project.sh (Stop hook).
# Exit 2 shows stderr to Claude; the edit itself has already landed.
set -uo pipefail

# Hooks stay silent on success. The local MCP adapter requests an explicit result.
mode=${1:-}
finish() {
  if [[ "$mode" == --report-status ]]; then printf '%s\n' "$1"; fi
  exit 0
}

PAYLOAD=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

FILE_PATH=$(jq -r '(.tool_input // .toolInput // {}) as $t | $t.file_path // $t.filePath // empty' <<<"$PAYLOAD")
[[ -L "$FILE_PATH" ]] && finish symlink
[[ -n "$FILE_PATH" && -f "$FILE_PATH" ]] || finish missing

# Only check files inside the project; never follow "..".
[[ "$FILE_PATH" == *"/../"* || "$FILE_PATH" == "../"* ]] && finish outside_project
# Compare physical paths so trailing slashes and symlinks (macOS /tmp) still match.
ROOT=$(cd -P "${CLAUDE_PROJECT_DIR:-${GROK_WORKSPACE_ROOT:-$PWD}}" 2>/dev/null && pwd -P) || exit 0
FILE_DIR=$(cd -P "$(dirname "$FILE_PATH")" 2>/dev/null && pwd -P) || exit 0
[[ "$FILE_DIR/" == "$ROOT"/* ]] || finish outside_project

# shellcheck source=scripts/lang.sh
. "$(dirname "$0")/lang.sh"
lang_disabled "$(lang_of "$FILE_PATH")" && finish disabled

has() { command -v "$1" >/dev/null 2>&1; }
OUTPUT=""
STATUS=""

case "$(tr '[:upper:]' '[:lower:]' <<<"${FILE_PATH##*.}")" in
  py|pyi)
    if has pyright; then
      OUTPUT=$(pyright "$FILE_PATH" 2>&1); STATUS=$?
    elif has python3; then
      # Syntax-check in memory: nothing is written, so no __pycache__ lands in the repo.
      # (py_compile refuses cfile="/dev/null" before reading the source, failing every file.)
      OUTPUT=$(python3 -I -c '
import sys, traceback
path = sys.argv[1]
with open(path, "rb") as f:
    source = f.read()
try:
    compile(source, path, "exec", dont_inherit=True)
except (SyntaxError, ValueError) as e:
    sys.stderr.write("".join(traceback.format_exception_only(type(e), e)))
    sys.exit(1)
' "$FILE_PATH" 2>&1); STATUS=$?
    fi ;;
  go)
    if has gofmt; then
      OUTPUT=$(gofmt -e -l "$FILE_PATH" 2>&1 >/dev/null); STATUS=$?
    fi ;;
  c|cpp|cc|h|hpp)
    # Without a compile database, include paths are unknown and every file would fail.
    if [[ -f "$ROOT/compile_commands.json" ]] && has clang-check; then
      OUTPUT=$(clang-check -p "$ROOT" "$FILE_PATH" 2>&1); STATUS=$?
    fi ;;
  zig)
    if has zig; then OUTPUT=$(zig ast-check "$FILE_PATH" 2>&1); STATUS=$?; fi ;;
  php)
    if has php; then OUTPUT=$(php -l "$FILE_PATH" 2>&1); STATUS=$?; fi ;;
  rb)
    if has ruby; then OUTPUT=$(ruby -c "$FILE_PATH" 2>&1); STATUS=$?; fi ;;
  lua)
    if has luac; then OUTPUT=$(luac -p "$FILE_PATH" 2>&1); STATUS=$?; fi ;;
  sh|bash|zsh)
    if has shellcheck; then
      OUTPUT=$(shellcheck -S warning "$FILE_PATH" 2>&1); STATUS=$?
    elif has bash; then
      OUTPUT=$(bash -n "$FILE_PATH" 2>&1); STATUS=$?
    fi ;;
  ex|exs)
    # Parse only; path passed via env so quotes in it can't break the expression.
    if has elixir; then
      OUTPUT=$(F="$FILE_PATH" elixir -e 'Code.string_to_quoted!(File.read!(System.fetch_env!("F")))' 2>&1); STATUS=$?
    fi ;;
  r)
    if has Rscript; then
      OUTPUT=$(F="$FILE_PATH" Rscript -e 'invisible(parse(file = Sys.getenv("F")))' 2>&1); STATUS=$?
    fi ;;
  dart)
    if has dart; then OUTPUT=$(dart analyze "$FILE_PATH" 2>&1); STATUS=$?; fi ;;
esac

[[ -n "$STATUS" ]] || finish no_checker
[[ $STATUS -eq 0 ]] && finish passed

# Hook feedback over 10k chars is replaced by a file pointer; stay well under.
HEADER="[HatchLock Compiler Loop] Check failed after editing $FILE_PATH. Fix this before moving on:"
# Cap the whole message (header included) well under the 10k hook-output limit.
FEEDBACK=$(head -n 40 <<<"$OUTPUT" | head -c $((7800 - ${#HEADER})))
{
  echo "$HEADER"
  echo "$FEEDBACK"
  [[ "$FEEDBACK" != "$OUTPUT" ]] && echo "… (truncated)"
} >&2
exit 2
