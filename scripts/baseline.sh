#!/usr/bin/env bash
# Record the project's compiler errors before an agent edits anything, so the
# end-of-turn check can tell new errors from ones that were already there.
#
#   baseline.sh capture   SessionStart hook (stdin: hook payload). Runs the
#                         whole-project compilers and saves their errors.
#   baseline.sh compare   Runs the same compilers again and prints JSON:
#                         what the session added, what it fixed, what remains.
#
# Add --report-status to capture for a one-word result. Baselines live in the
# plugin data directory, never in the project.
set -uo pipefail

SCRIPTS=$(cd "$(dirname "$0")" && pwd)
# shellcheck source=scripts/lang.sh
. "$SCRIPTS/lang.sh"
# shellcheck source=scripts/checks.sh
. "$SCRIPTS/checks.sh"

action=${1:-}
mode=${2:-}
PAYLOAD=$(cat)
command -v jq >/dev/null 2>&1 || exit 0

finish() {
  if [[ "$action" == compare ]]; then
    jq -nc --arg s "$1" '{status: $s, new_count: 0, fixed_count: 0, still_failing: 0, new: [], fixed: [], checkers: []}'
  elif [[ "$mode" == --report-status ]]; then
    printf '%s\n' "$1"
  fi
  exit 0
}

[[ "${HATCHLOCK_BASELINE:-1}" != 0 ]] || finish disabled
ROOT="${CLAUDE_PROJECT_DIR:-${GROK_WORKSPACE_ROOT:-$PWD}}"
cd "$ROOT" 2>/dev/null || exit 0
command -v git >/dev/null 2>&1 || exit 0
[[ "$(git rev-parse --is-inside-work-tree 2>/dev/null)" == true ]] || finish not_git
FILE=$(hl_baseline_file "$(hl_session_id)")
[[ -n "$FILE" ]] || finish no_session

# Every tracked and untracked file, so each language present gets checked.
CHANGED=$(git ls-files --cached --others --exclude-standard | sort -u) || exit 0
export HL_PROJECT_ONLY=1

# A cheap fingerprint of the source files: if it changes while the compilers
# run, the agent has started editing and the result is not a clean baseline.
# Build output (Cargo.lock, target/, obj/ ...) is left out: compilers write it.
fingerprint() {
  git ls-files --cached --others --exclude-standard |
    grep -E '\.(ts|tsx|mts|cts|js|jsx|mjs|cjs|vue|rs|go|cs|swift|json|toml|mod|csproj)$' |
    grep -vE '(^|/)(target|obj|bin|\.build|node_modules)/|(^|/)(Cargo\.lock|go\.sum|package-lock\.json|packages\.lock\.json|Package\.resolved)$' |
    while IFS= read -r f; do [[ -f "$f" ]] && cksum "$f"; done | cksum
}

OUT=$(mktemp -d) || exit 0
trap 'rm -rf "$OUT"' EXIT

# checkers <out-dir>: one JSON object per run, keyed by checker label.
checkers() {
  local n
  for ((n = 1; n <= HL_N; n++)); do
    jq -R -s -c -L "$SCRIPTS" --arg root "$PWD" --arg label "$(<"$1/$n.label")" --argjson rc "$(<"$1/$n.rc")" \
      'include "diagnostics"; {($label): {rc: $rc, items: (if $rc == 0 then [] else hl_diagnostics($root; $rc) end)}}' \
      <"$1/$n.out" || return 1
  done | jq -sc 'add // {}'
}

case "$action" in
  capture)
    # Only a new session starts clean. A resumed or compacted session keeps its
    # first baseline; recording one now would hide the earlier turns' errors.
    source=$(jq -r '.source // "startup"' <<<"$PAYLOAD")
    [[ "$source" == startup ]] || finish kept
    # Baselines of sessions nobody will resume.
    find "$(dirname "$FILE")" -maxdepth 1 -name 'hatchlock-baseline-*' -mtime +30 -exec rm -rf {} + 2>/dev/null
    # First, and fast: the compilers below can still be running when the agent edits.
    if tree=$(umask 077; hl_tree "$FILE.objects"); then
      printf '%s %s\n' "$tree" "$(git rev-parse --verify --quiet HEAD)" >"$FILE.objects/snapshot"
    fi
    before=$(fingerprint)
    hl_checks "$OUT"
    (( HL_N )) || { rm -f "$FILE"; finish no_checker; }
    result=$(checkers "$OUT") || finish failed
    [[ "$(fingerprint)" == "$before" ]] || { rm -f "$FILE"; finish changed; }
    umask 077
    if ! { mkdir -p "$(dirname "$FILE")" &&
      jq -c --arg root "$PWD" '{version: 1, root: $root, created: (now | todate), checkers: .}' <<<"$result" >"$FILE.tmp.$$" &&
      mv -f "$FILE.tmp.$$" "$FILE"; }; then
      rm -f "$FILE.tmp.$$"
      finish failed
    fi
    finish captured
    ;;
  compare)
    [[ -f "$FILE" ]] || finish no_baseline
    base=$(jq -ce 'select(.version == 1) | .checkers' "$FILE" 2>/dev/null) || finish no_baseline
    hl_checks "$OUT"
    (( HL_N )) || finish no_checker
    now=$(checkers "$OUT") || exit 1
    jq -nc -L "$SCRIPTS" --argjson base "$base" --argjson now "$now" '
      include "diagnostics";
      [$now | to_entries[] | select($base[.key]) | .key as $k
        | hl_compare($base[$k].items; .value.items)
        | {new: [.new[] | .checker = $k | del(.text)], fixed: [.fixed[] | .checker = $k | del(.text)], still}]
      | {status: (if any(.[]; .new | length > 0) then "new_errors" else "no_new_errors" end),
         new_count: (map(.new | length) | add // 0), fixed_count: (map(.fixed | length) | add // 0),
         still_failing: (map(.still) | add // 0),
         new: (map(.new[]) | .[0:50]), fixed: (map(.fixed[]) | .[0:50]),
         checkers: [$now | keys[] | select($base[.])]}'
    ;;
  *) exit 1 ;;
esac
