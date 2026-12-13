#!/usr/bin/env bash
# Stop hook: once per turn, run whole-project compilers for each language with
# uncommitted changes. Exit 2 makes Claude continue and fix the errors.
set -uo pipefail

# shellcheck source=scripts/lang.sh
. "$(dirname "$0")/lang.sh"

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
[[ -n "$CHANGED" ]] || finish unchanged
changed() { grep -qE "\.($1)$" <<<"$CHANGED"; }
has() { command -v "$1" >/dev/null 2>&1; }

REPORT=""
RESULT=no_checker
run() { # run <label> <cmd...>: append output of failing commands to REPORT
  local label=$1 out; shift
  RESULT=passed
  out=$("$@" 2>&1) && return 0
  REPORT+="== $label =="$'\n'"$out"$'\n'
}

if ! lang_disabled typescript && changed 'ts|tsx|mts|cts|js|jsx|mjs|cjs|vue' && [[ -f tsconfig.json && -x node_modules/.bin/tsc ]]; then
  # Keep the incremental build-info file out of the user's repo.
  CACHE="${CLAUDE_PLUGIN_DATA:-${TMPDIR:-/tmp}}"
  BUILDINFO="$CACHE/hatchlock-$(cksum <<<"$ROOT" | cut -d' ' -f1).tsbuildinfo"
  run "tsc" node_modules/.bin/tsc --noEmit --pretty false --incremental --tsBuildInfoFile "$BUILDINFO"
fi
if ! lang_disabled rust && changed 'rs' && [[ -f Cargo.toml ]] && has cargo; then
  run "cargo check" cargo check --message-format=short
fi
if ! lang_disabled go && changed 'go' && [[ -f go.mod ]] && has go; then
  run "go vet" go vet ./...
fi
# Maven/Gradle projects need their classpath; bare javac would fail every file.
if ! lang_disabled java && changed 'java' && has javac && ! compgen -G "pom.xml" >/dev/null && ! compgen -G "build.gradle*" >/dev/null; then
  JAVA=()
  while IFS= read -r f; do [[ -f "$f" ]] && JAVA+=("$f"); done < <(grep -E '\.java$' <<<"$CHANGED")
  if (( ${#JAVA[@]} )); then
    TMP_OUT=$(mktemp -d)
    run "javac" javac -Xlint:all -d "$TMP_OUT" "${JAVA[@]}"
    rm -rf "$TMP_OUT"
  fi
fi
if ! lang_disabled csharp && changed 'cs' && compgen -G "*.csproj" >/dev/null && has dotnet; then
  run "dotnet build" dotnet build --no-restore -v q
fi
if ! lang_disabled swift && changed 'swift' && [[ -f Package.swift ]] && has swift; then
  run "swift build" swift build
fi
if ! lang_disabled terraform && changed 'tf|tfvars' && has terraform; then
  while IFS= read -r dir; do
    # validate needs `terraform init` first; skip uninitialized directories.
    [[ -d "$dir/.terraform" ]] && run "terraform validate ($dir)" terraform -chdir="$dir" validate -no-color
  done < <(grep -E '\.(tf|tfvars)$' <<<"$CHANGED" | while IFS= read -r f; do dirname "$f"; done | sort -u)
fi

[[ -z "$REPORT" ]] && finish "$RESULT"

FEEDBACK=$(head -n 40 <<<"$REPORT" | head -c 7800)
{
  echo "[HatchLock Project Check] The project does not pass its checks yet. Fix these errors before finishing:"
  echo "$FEEDBACK"
  [[ "$FEEDBACK" != "${REPORT%$'\n'}" ]] && echo "… (truncated)"
} >&2
exit 2
