# shellcheck shell=bash
# Shared by verify-project.sh and baseline.sh (sourced, not executed).

# Plain UTF-8 file names from every git command below, not "\340\246...".
# Appended, so settings the user passes this way still apply.
n=${GIT_CONFIG_COUNT:-0}
export GIT_CONFIG_COUNT=$((n + 1)) "GIT_CONFIG_KEY_$n=core.quotePath" "GIT_CONFIG_VALUE_$n=false"
unset n

has() { command -v "$1" >/dev/null 2>&1; }

# hl_checks <out-dir>: run the whole-project compilers for the languages in
# $CHANGED (newline-separated paths relative to $ROOT; the caller has cd'd
# there). Each run n leaves n.label, n.scope (project or files), n.rc and n.out
# in <out-dir>, and HL_N holds the number of runs. With HL_PROJECT_ONLY=1, the
# file-scoped checkers (javac, terraform) are skipped: their results depend on
# which files changed, so they cannot be compared between two moments.
hl_checks() {
  local out=$1
  HL_N=0
  changed() { grep -qE "\.($1)$" <<<"$CHANGED"; }
  record() { # record <label> <scope> <cmd...>
    local label=$1 scope=$2; shift 2
    HL_N=$((HL_N + 1))
    printf '%s' "$label" >"$out/$HL_N.label"
    printf '%s' "$scope" >"$out/$HL_N.scope"
    "$@" >"$out/$HL_N.out" 2>&1
    printf '%s' "$?" >"$out/$HL_N.rc"
  }

  if ! lang_disabled typescript && changed 'ts|tsx|mts|cts|js|jsx|mjs|cjs|vue' && [[ -f tsconfig.json && -x node_modules/.bin/tsc ]]; then
    # Keep the incremental build-info file out of the user's repo.
    local cache="${CLAUDE_PLUGIN_DATA:-${TMPDIR:-/tmp}}"
    local buildinfo
    buildinfo="$cache/hatchlock-$(cksum <<<"$ROOT" | cut -d' ' -f1).tsbuildinfo"
    record "tsc" project node_modules/.bin/tsc --noEmit --pretty false --incremental --tsBuildInfoFile "$buildinfo"
  fi
  if ! lang_disabled rust && changed 'rs' && [[ -f Cargo.toml ]] && has cargo; then
    record "cargo check" project cargo check --message-format=short
  fi
  if ! lang_disabled go && changed 'go' && [[ -f go.mod ]] && has go; then
    record "go vet" project go vet ./...
  fi
  if ! lang_disabled csharp && changed 'cs' && compgen -G "*.csproj" >/dev/null && has dotnet; then
    record "dotnet build" project dotnet build --no-restore -v q
  fi
  if ! lang_disabled swift && changed 'swift' && [[ -f Package.swift ]] && has swift; then
    record "swift build" project swift build
  fi
  [[ "${HL_PROJECT_ONLY:-0}" == 1 ]] && return 0
  # Maven/Gradle projects need their classpath; bare javac would fail every file.
  if ! lang_disabled java && changed 'java' && has javac && ! compgen -G "pom.xml" >/dev/null && ! compgen -G "build.gradle*" >/dev/null; then
    local java=() f tmp_out
    while IFS= read -r f; do [[ -f "$f" ]] && java+=("$f"); done < <(grep -E '\.java$' <<<"$CHANGED")
    if (( ${#java[@]} )); then
      tmp_out=$(mktemp -d)
      record "javac" files javac -Xlint:all -d "$tmp_out" "${java[@]}"
      rm -rf "$tmp_out"
    fi
  fi
  if ! lang_disabled terraform && changed 'tf|tfvars' && has terraform; then
    local dir
    while IFS= read -r dir; do
      # validate needs `terraform init` first; skip uninitialized directories.
      [[ -d "$dir/.terraform" ]] && record "terraform validate ($dir)" files terraform -chdir="$dir" validate -no-color
    done < <(grep -E '\.(tf|tfvars)$' <<<"$CHANGED" | while IFS= read -r f; do dirname "$f"; done | sort -u)
  fi
  return 0
}

# hl_baseline_file <session-id>: where this project's baseline for a session lives.
# Prints nothing when there is no usable session id.
hl_baseline_file() {
  local id
  id=$(tr -cd 'A-Za-z0-9_.-' <<<"$1" | head -c 80)
  [[ -n "$id" ]] || return 0
  printf '%s/hatchlock-baseline-%s-%s.json' "${CLAUDE_PLUGIN_DATA:-${TMPDIR:-/tmp}}" \
    "$(cksum <<<"$ROOT" | cut -d' ' -f1)" "$id"
}

# hl_session_id: the session id from a hook payload in $PAYLOAD.
hl_session_id() {
  jq -r '.session_id // .sessionId // empty | tostring' <<<"$PAYLOAD" 2>/dev/null
}

# Session snapshot: lets the end-of-turn check see code that reached the project
# without passing the edit hook, such as a file written by a shell command.
# Objects go to a store beside the baseline; the project's .git is only read.

# hl_git <store> <git args...>
hl_git() {
  local store=$1 objects; shift
  # Resolved first: with GIT_OBJECT_DIRECTORY set, this would name the store.
  objects=$(cd "$(git rev-parse --git-path objects)" && pwd) || return 1
  GIT_OBJECT_DIRECTORY="$store" GIT_ALTERNATE_OBJECT_DIRECTORIES="$objects" git "$@"
}

# hl_tree <store>: print the id of a tree holding the source files as they are now,
# tracked or not. Only changed files with suppression rules are read.
hl_tree() {
  local store=$1 index patterns=() ext
  for ext in js jsx mjs cjs ts tsx mts cts vue svelte astro py pyi php rs go java kt kts cs swift rb sh bash zsh dart c cpp cc h hpp ex exs lua tf tfvars r; do
    patterns+=(":(icase)*.$ext")
  done
  mkdir -p "$store" && index=$(mktemp) || return 1
  cp "$(git rev-parse --git-path index)" "$index" 2>/dev/null || rm -f "$index"
  git ls-files -z --modified --others --exclude-standard -- "${patterns[@]}" |
    GIT_INDEX_FILE="$index" hl_git "$store" update-index -z --add --remove --stdin 2>/dev/null &&
    GIT_INDEX_FILE="$index" hl_git "$store" write-tree 2>/dev/null
  local rc=$?
  rm -f "$index"
  return $rc
}

# hl_session_suppressions <baseline-file>: "path:line:text" for each suppression this
# session added to files that are uncommitted, or in commits not on a remote yet.
# Work that came in with a pull is someone else's. Prints nothing without a snapshot.
hl_session_suppressions() {
  local store="$1.objects" was now head f found
  [[ -f "$store/snapshot" ]] || return 0
  read -r was head <"$store/snapshot"
  now=$(hl_tree "$store") || return 0
  [[ "$was" != "$now" ]] || return 0
  comm -12 \
    <(hl_git "$store" diff --name-only --relative --no-renames --diff-filter=d "$was" "$now" -- | sort -u) \
    <({ printf '%s\n' "$CHANGED"; git log --name-only --relative --format= "$head..HEAD" --not --remotes 2>/dev/null; } | sort -u) |
    while IFS= read -r f; do
      found=$(jq -n --arg f "$PWD/$f" --rawfile old <(hl_git "$store" show "$was:./$f" 2>/dev/null) --rawfile new <(hl_git "$store" show "$now:./$f") \
        '{tool_input: {file_path: $f, old_string: $old, content: $new}}' | "$SCRIPTS/guard-escape-hatches.sh" 2>&1 >/dev/null)
      # The guard's first and last lines are its own text.
      [[ $? -ne 2 ]] || sed -e '1d' -e '$d' -e "s|^|${f//[|\\&]/_}:|" <<<"$found"
    done
}
