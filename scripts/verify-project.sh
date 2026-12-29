#!/usr/bin/env bash
# Stop hook: once per turn, run whole-project compilers for each language with
# uncommitted changes. Exit 2 makes Claude continue and fix the errors.
# When baseline.sh recorded the project's errors at session start, only errors
# this session introduced are reported; errors that were already there are not.
set -uo pipefail

SCRIPTS=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=scripts/lang.sh
. "$SCRIPTS/lang.sh"
# shellcheck source=scripts/checks.sh
. "$SCRIPTS/checks.sh"

PAYLOAD=$(cat)
command -v jq >/dev/null 2>&1 || exit 0
# Already continuing because of this hook: don't trap Claude in a loop.
[[ "$(jq -r '.stop_hook_active // .stopHookActive // false' <<<"$PAYLOAD")" == "true" ]] && exit 0

# Stop hooks keep silent success. Local MCP callers also need to know if any
# compiler actually ran. An absent status signals an incomplete check.
mode=${1:-}
finish() {
  if [[ "$mode" == --report-status ]]; then printf '%s\n' "$1"; fi
  exit 0
}

ROOT="${CLAUDE_PROJECT_DIR:-${GROK_WORKSPACE_ROOT:-$PWD}}"
cd "$ROOT" 2>/dev/null || exit 0
command -v git >/dev/null 2>&1 || exit 0
[[ "$(git rev-parse --is-inside-work-tree 2>/dev/null)" == true ]] || finish not_git

# --cached includes the entire index before the first commit. Keep paths
# relative to the selected project, including in a monorepo.
changed_paths() {
  git diff --cached --name-only --relative -- &&
    git diff --name-only --relative -- &&
    git ls-files --others --exclude-standard
}
CHANGED=$(changed_paths | sort -u) || exit 0

# The session's baseline, if one was recorded and the user has not turned it off.
BASE="" HIDDEN=""
if [[ "${HATCHLOCK_BASELINE:-1}" != 0 ]]; then
  file=$(hl_baseline_file "$(hl_session_id)")
  [[ -n "$file" ]] && HIDDEN=$(hl_session_suppressions "$file")
fi
[[ -n "$CHANGED" || -n "$HIDDEN" ]] || finish unchanged

OUT=$(mktemp -d) || exit 0
trap 'rm -rf "$OUT"' EXIT
hl_checks "$OUT"
(( HL_N )) || [[ -n "$HIDDEN" ]] || finish no_checker

if [[ "${HATCHLOCK_BASELINE:-1}" != 0 ]]; then
  [[ -n "$file" && -f "$file" ]] && BASE=$(jq -ce 'select(.version == 1) | .checkers' "$file" 2>/dev/null)
fi

REPORT=""
NEW=0 OLD=0 FIXED=0 UNBASED=0
for ((n = 1; n <= HL_N; n++)); do
  label=$(<"$OUT/$n.label") rc=$(<"$OUT/$n.rc")
  base_items=$([[ -n "$BASE" && $(<"$OUT/$n.scope") == project ]] &&
    jq -ce --arg l "$label" '.[$l].items // empty' <<<"$BASE")
  if [[ -z "$base_items" ]]; then
    # No baseline for this checker: every error counts, as before.
    [[ "$rc" -eq 0 ]] || { UNBASED=1; REPORT+="== $label =="$'\n'"$(<"$OUT/$n.out")"$'\n'; }
    continue
  fi
  # $rc may be 0 with errors cleared; parsing a passing run yields no errors.
  result=$(jq -R -s -c -L "$SCRIPTS" --arg root "$PWD" --argjson rc "$rc" --argjson base "$base_items" \
    'include "diagnostics"; hl_compare($base; if $rc == 0 then [] else hl_diagnostics($root; $rc) end)' \
    <"$OUT/$n.out") || { UNBASED=1; REPORT+="== $label =="$'\n'"$(<"$OUT/$n.out")"$'\n'; continue; }
  NEW=$((NEW + $(jq '.new | length' <<<"$result")))
  OLD=$((OLD + $(jq '.still' <<<"$result")))
  FIXED=$((FIXED + $(jq '.fixed | length' <<<"$result")))
  new_text=$(jq -r '.new[].text' <<<"$result")
  [[ -z "$new_text" ]] || REPORT+="== $label =="$'\n'"$new_text"$'\n'
done

if [[ -n "$HIDDEN" ]]; then
  {
    echo "[HatchLock Turn Check] This session added lines that hide an error. The edit check did not see them, for example because a shell command wrote them:"
    head -n 20 <<<"$HIDDEN" | cut -c1-300
    echo "Fix the code instead. Only add \"hatchlock-allow: <reason>\" on a line if the user explicitly asked for it."
  } >&2
fi
if [[ -z "$REPORT" ]]; then
  [[ -z "$HIDDEN" ]] || exit 2
  finish passed
fi

plural() { if (( $1 == 1 )); then printf '1 %s' "$2"; else printf '%s %ss' "$1" "$2"; fi; }
FEEDBACK=$(head -n 40 <<<"$REPORT" | head -c 7400)
{
  if (( NEW && ! UNBASED )); then
    echo "[HatchLock Project Check] This session's changes introduced $(plural "$NEW" "new error"). They were not in the project when the session started, so they are not pre-existing. Fix them before finishing:"
  else
    echo "[HatchLock Project Check] The project does not pass its checks yet. Fix these errors before finishing:"
  fi
  echo "$FEEDBACK"
  [[ "$FEEDBACK" != "${REPORT%$'\n'}" ]] && echo "… (truncated)"
  if (( OLD || FIXED )); then
    echo "Not counted: $(plural "$OLD" "error") already in the project before this session. Fixed this session: $FIXED."
  fi
} >&2
exit 2
